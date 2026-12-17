import type { Config } from 'jest';
import baseConfig from './jest.config.ts';

const config: Config = {
  ...baseConfig,
  coverageReporters: baseConfig.coverageReporters?.map((reporter) =>
    reporter === 'text' ? ['text', { file: 'coverage.txt', path: './coverage' }] : reporter
  )
};

export default config;
