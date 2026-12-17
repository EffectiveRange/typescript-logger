import os from 'node:os';
import { configure } from 'safe-stable-stringify';
import winston, { Logger } from 'winston';

const { combine, timestamp, errors, json, colorize, printf } = winston.format;
const { Console, File } = winston.transports;
const stringify = configure({ deterministic: false });

export type LogLevel = 'error' | 'warn' | 'info' | 'http' | 'verbose' | 'debug' | 'silly';

export type FileLoggerOptions = Omit<winston.transports.FileTransportOptions, 'format' | 'stream'> & {
  filename: string;
};

export interface LoggerOptions {
  application: string;
  appVersion: string;
  level?: LogLevel;
  timeZone?: string;
  file?: FileLoggerOptions;
}

function createTimestampFormatter(timeZone: string): () => string {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    fractionalSecondDigits: 3,
    timeZoneName: 'longOffset',
    hour12: false
  });

  return (): string => {
    const map = Object.fromEntries(formatter.formatToParts(new Date()).map((part) => [part.type, part.value]));
    const normalizedOffset = map.timeZoneName.replace(/^(?:GMT|UTC)/, '');
    const offset = normalizedOffset === '' || normalizedOffset === '+00:00' ? 'Z' : normalizedOffset;

    return `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute}:${map.second}.${map.fractionalSecond} ${offset}`;
  };
}

export type { Logger };

export function createLogger(options: LoggerOptions): Logger {
  if (!options.application?.trim()) {
    throw new TypeError('application must be a non-empty string');
  }
  if (!options.appVersion?.trim()) {
    throw new TypeError('appVersion must be a non-empty string');
  }
  const level = options.level ?? 'info';
  if (!Object.hasOwn(winston.config.npm.levels, level)) {
    throw new TypeError(`Invalid log level: ${level}`);
  }
  if (options.file && !options.file.filename?.trim()) {
    throw new TypeError('file.filename must be a non-empty string');
  }

  const timeZonedFormat = createTimestampFormatter(options.timeZone ?? 'UTC');
  const consoleFormat = combine(
    timestamp({ format: timeZonedFormat }),
    colorize({ all: true }),
    printf(({ timestamp, level, message, stack, ...meta }) => {
      const contextString = meta['context'] ? ` [${meta['context']}]` : '';
      delete meta['context'];

      const metaString = Object.keys(meta).length
        ? ` ${stringify(meta, (_key, value: unknown): unknown => (typeof value === 'bigint' ? value.toString() : value))}`
        : '';

      return `${timestamp} [${level}]: ${stack || message}${contextString}${metaString}`;
    })
  );
  const transports: winston.transport[] = [
    new Console({
      format: consoleFormat
    })
  ];
  if (options.file) {
    transports.push(
      new File({
        ...options.file,
        format: combine(timestamp({ format: timeZonedFormat }), json())
      })
    );
  }

  return winston.createLogger({
    level,
    format: errors({ stack: true }),
    defaultMeta: {
      hostname: os.hostname(),
      application: options.application,
      app_version: options.appVersion
    },
    transports
  });
}

export const defaultLogger = winston.createLogger({ silent: true });

export function childLogger(context: string, logger?: Logger): Logger {
  return (logger ?? defaultLogger).child({ context });
}

export class LoggerBuilder {
  private readonly options: LoggerOptions;

  constructor(application: string, appVersion: string) {
    this.options = { application, appVersion };
  }

  withLevel(level: LogLevel): this {
    this.options.level = level;
    return this;
  }

  withTimeZone(timeZone: string): this {
    this.options.timeZone = timeZone;
    return this;
  }

  withFile(file: FileLoggerOptions): this {
    this.options.file = { ...file };
    return this;
  }

  withoutFile(): this {
    delete this.options.file;
    return this;
  }

  build(): Logger {
    return createLogger(this.options);
  }
}
