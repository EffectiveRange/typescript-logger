[![CI](https://github.com/EffectiveRange/typescript-logger/actions/workflows/ci.yaml/badge.svg)](https://github.com/EffectiveRange/typescript-logger/actions/workflows/ci.yaml)

# typescript-logger

Contextual structured logging library for TypeScript.

## Installation

```sh
npm install @effectiverange/typescript-logger
```

This ESM package is published to GitHub Packages. Configure the `@effectiverange`
scope to use `https://npm.pkg.github.com` and authenticate before installing.

## Create an application logger

```ts
import { createLogger } from '@effectiverange/typescript-logger';

const logger = createLogger({
  application: 'orders-api',
  appVersion: '1.2.3',
  level: 'info',
  timeZone: 'Europe/Budapest',
  file: { filename: 'logs/orders-api.log', maxsize: 10_000_000, maxFiles: 5 }
});
```

`application` and `appVersion` are required, non-empty strings. `level` defaults to
`info` and accepts Winston's npm levels (`error`, `warn`, `info`, `http`, `verbose`,
`debug`, `silly`). `timeZone` defaults to `UTC` and accepts time zones supported by
`Intl.DateTimeFormat`. Invalid configuration throws during construction.
Configuration is local to each root logger; the library does not read environment
variables or create an application logger on import.

Console logging is always enabled with colored, human-readable output. Omit
`file` to disable file logging (the default). File options accept Winston file
transport settings, including rotation and a transport-specific `level`; a
`filename` is required, and the library controls the format. File output is JSON
with error stacks. Both outputs include `hostname`, `application`, `app_version`
and timestamps formatted as `YYYY-MM-DD HH:mm:ss.SSS Z` in UTC, or with a numeric
offset such as `+01:00` in other zones.

Console metadata is serialized safely: circular references become `"[Circular]"`
and `BigInt` values become decimal strings, preserving their precision.

## Dependency injection and child loggers

```ts
import { childLogger, type Logger } from '@effectiverange/typescript-logger';

class OrderService {
  private readonly logger: Logger;

  constructor(logger: Logger) {
    this.logger = childLogger(OrderService.name, logger);
  }

  submit(orderId: string): void {
    this.logger.info('Submitting order', { orderId });
  }
}

const service = new OrderService(logger);
service.submit('order-123');
```

Children share the root's transports and configuration, and add a `context` field
to JSON output and `[OrderService]` to console output. Native Winston
`logger.child({ context: 'OrderService', component: 'checkout' })` is also supported.
An optional dependency can use `childLogger('MyLibrary', logger)` without a root
logger: it falls back to the exported silent `defaultLogger`, so libraries need
not configure application logging themselves.

Applications own root logger lifecycles: attach an `error` listener to handle
transport failures, call `logger.end()` and wait for `finish` when flushing on
shutdown, then call `logger.close()` to release transports. Children should not
close shared transports.

## Builder

```ts
import { LoggerBuilder } from '@effectiverange/typescript-logger';

const logger = new LoggerBuilder('orders-api', '1.2.3')
  .withLevel('debug')
  .withTimeZone('UTC')
  .withFile({ filename: 'logs/orders-api.log' })
  .build();
```

The builder uses the same defaults and validation as `createLogger`.
`withoutFile()` removes a previously configured file transport. Each `build()`
creates an independent root logger.

## Development

```sh
npm ci
npm run build
npm run typecheck
npm run lint
npm run test:ci
```

`typecheck` checks source, tests and the Jest configuration without emitting files.
`test:ci` enforces coverage thresholds through Jest: 95% lines, functions and
statements, and 85% branches.
