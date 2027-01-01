import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import winston from 'winston';
import { childLogger, createLogger, defaultLogger, type Logger, LoggerBuilder, type LoggerOptions } from '../src';

const roots: Logger[] = [];
const directories: string[] = [];
const options: LoggerOptions = { application: 'test-app', appVersion: '1.2.3' };

function root(overrides: Partial<LoggerOptions> = {}): Logger {
  const logger = createLogger({ ...options, ...overrides });
  roots.push(logger);
  return logger;
}

function captureConsole(): string[] {
  const lines: string[] = [];
  jest.spyOn(process.stdout, 'write').mockImplementation((chunk): boolean => {
    lines.push(stripVTControlCharacters(String(chunk)));
    return true;
  });
  return lines;
}

afterEach(async () => {
  for (const logger of roots.splice(0)) {
    logger.close();
  }
  jest.restoreAllMocks();
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe('createLogger', () => {
  it('creates a console-only logger with default configuration and metadata', () => {
    const lines = captureConsole();
    const logger = root();

    expect(logger.level).toBe('info');
    expect(logger.transports).toHaveLength(1);
    expect(logger.transports[0]).toBeInstanceOf(winston.transports.Console);
    logger.info('hello', { requestId: '123' });

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3} Z \[info]: hello /);
    expect(lines[0]).toContain(`"hostname":"${os.hostname()}"`);
    expect(lines[0]).toContain('"application":"test-app"');
    expect(lines[0]).toContain('"app_version":"1.2.3"');
    expect(lines[0]).toContain('"requestId":"123"');
  });

  it('keeps independently configured time zones, levels and applications separate', () => {
    const lines = captureConsole();
    const east = root({ timeZone: 'Asia/Kathmandu', level: 'debug', application: 'east' });
    const west = root({ timeZone: 'Pacific/Marquesas', level: 'warn', application: 'west' });

    east.debug('east message');
    west.info('hidden message');
    west.warn('west message');
    east.debug('east again');

    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain(' +05:45 [debug]: east message');
    expect(lines[0]).toContain('"application":"east"');
    expect(lines[1]).toContain(' -09:30 [warn]: west message');
    expect(lines[1]).toContain('"application":"west"');
    expect(lines[2]).toContain(' +05:45 [debug]: east again');
  });

  it('prints error stacks and child context to the console', () => {
    const lines = captureConsole();
    const error = new Error('something failed');
    const logger = childLogger('Service', root());

    logger.error(error);
    logger.info('done', { count: 2 });

    expect(lines[0]).toContain(error.stack);
    expect(lines[0]).toContain('[Service]');
    expect(lines[1]).toContain('[info]: done [Service]');
    expect(lines[1]).toContain('"count":2');
    expect(lines[1]).not.toContain('"context"');
  });

  it('formats console messages when callers remove default metadata', () => {
    const lines = captureConsole();
    const logger = root();
    logger.defaultMeta = null;
    logger.info('plain');
    expect(lines[0]).toMatch(/ Z \[info]: plain\n$/);
  });

  it('serializes circular metadata and BigInt values without throwing or losing precision', () => {
    const lines = captureConsole();
    const logger = root();
    const circular: { self?: unknown } = {};
    circular.self = circular;
    const id = 9007199254740993n;

    expect(() => logger.info('complex metadata', { circular, id })).not.toThrow();
    logger.info('still logging');

    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('"circular":{"self":"[Circular: 1]"}');
    expect(lines[0]).toContain('"id":"9007199254740993"');
    expect(lines[1]).toContain('still logging');
    expect(circular.self).toBe(circular);
  });

  it('writes structured JSON with metadata, context and error stacks to an opt-in file', async () => {
    captureConsole();
    const directory = await mkdtemp(path.join(os.tmpdir(), 'typescript-logger-'));
    directories.push(directory);
    const filename = path.join(directory, 'app.log');
    const logger = root({ file: { filename, maxsize: 1_000_000, maxFiles: 2 } });
    const error = new Error('file failure');

    expect(logger.transports).toHaveLength(2);
    expect(logger.transports[1]).toBeInstanceOf(winston.transports.File);
    childLogger('FileService', logger).error(error);
    logger.info('complete', { count: 2 });
    const finished = once(logger, 'finish');
    logger.end();
    await finished;

    const entries = (await readFile(filename, 'utf8'))
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      level: 'error',
      message: 'file failure',
      stack: error.stack,
      application: 'test-app',
      app_version: '1.2.3',
      hostname: os.hostname(),
      context: 'FileService'
    });
    expect(entries[0].timestamp).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3} Z$/);
    expect(entries[1]).toMatchObject({ level: 'info', message: 'complete', count: 2 });
    expect(await readFile(filename, 'utf8')).not.toContain('\u001b');
  });

  it.each([
    [{ application: '' }, 'application'],
    [{ application: '  ' }, 'application'],
    [{ appVersion: '' }, 'appVersion'],
    [{ level: 'invalid' }, 'Invalid log level'],
    [{ level: 'toString' }, 'Invalid log level'],
    [{ file: { filename: '' } }, 'file.filename'],
    [{ file: { filename: '  ' } }, 'file.filename']
  ])('rejects invalid configuration %j', (invalid, message) => {
    // Exercise JavaScript callers as well as the statically typed API.
    expect(() => createLogger({ ...options, ...invalid } as LoggerOptions)).toThrow(message);
  });

  it('rejects an invalid time zone before creating transports', () => {
    expect(() => root({ timeZone: 'not/a-zone' })).toThrow(RangeError);
  });

  it('provides silent fallback logging for optional dependencies', () => {
    const lines = captureConsole();
    expect(defaultLogger.silent).toBe(true);
    childLogger('OptionalService').info('not printed');
    expect(lines).toHaveLength(0);
  });
});

describe('LoggerBuilder', () => {
  it('uses the factory defaults', () => {
    const logger = new LoggerBuilder('builder-app', '2.0.0').build();
    roots.push(logger);
    expect(logger.level).toBe('info');
    expect(logger.defaultMeta).toMatchObject({ application: 'builder-app', app_version: '2.0.0' });
    expect(logger.transports).toHaveLength(1);
  });

  it('builds independent roots and can remove a file configuration', () => {
    const lines = captureConsole();
    const builder = new LoggerBuilder('builder-app', '2.0.0').withLevel('debug').withTimeZone('Asia/Kathmandu');
    const first = builder.build();
    const second = builder.withLevel('error').withTimeZone('UTC').build();
    roots.push(first, second);

    first.debug('first');
    second.info('hidden');
    second.error('second');
    expect(first).not.toBe(second);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain(' +05:45 [debug]: first');
    expect(lines[1]).toContain(' Z [error]: second');

    const third = builder.withFile({ filename: 'unused.log' }).withoutFile().build();
    roots.push(third);
    expect(third.transports).toHaveLength(1);
  });

  it('supports opt-in file output and snapshots the supplied file settings', async () => {
    captureConsole();
    const directory = await mkdtemp(path.join(os.tmpdir(), 'typescript-logger-'));
    directories.push(directory);
    const filename = path.join(directory, 'builder.log');
    const file = { filename };
    const builder = new LoggerBuilder('builder-app', '2.0.0').withFile(file);
    file.filename = path.join(directory, 'changed.log');
    const logger = builder.build();
    roots.push(logger);
    logger.info('built');
    const finished = once(logger, 'finish');
    logger.end();
    await finished;
    expect(JSON.parse((await readFile(filename, 'utf8')).trim())).toMatchObject({
      application: 'builder-app',
      app_version: '2.0.0',
      message: 'built'
    });
  });
});
