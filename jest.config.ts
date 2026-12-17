import type { Config } from 'jest';

const config: Config = {
  testEnvironment: 'node',
  extensionsToTreatAsEsm: ['.ts'],
  transform: {
    '^.+\\.ts$': ['ts-jest', { useESM: true, tsconfig: 'tsconfig.test.json' }]
  },
  moduleNameMapper: {
    '^(\\.{1,2}/.*)\\.js$': '$1'
  },
  testMatch: ['<rootDir>/tests/**/*.test.ts'],
  collectCoverageFrom: ['src/**/*.ts', '!src/index.ts'],
  coverageReporters: [['text', { file: 'coverage.txt', path: './coverage' }], 'lcov', 'json-summary'],
  coverageThreshold: {
    global: {
      lines: 95,
      functions: 95,
      branches: 85,
      statements: 95
    }
  }
};

export default config;
