module.exports = {
  preset: 'jest-expo',
  setupFilesAfterEnv: [
    '<rootDir>/src/__tests__/setup.ts',
    '<rootDir>/src/__tests__/utils/customMatchers.ts',
  ],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  testMatch: ['**/__tests__/**/*.test.{ts,tsx}'],
  // The database suite talks to a live Supabase project; run it with `npm run test:database`
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/src/__tests__/database/'],
  collectCoverageFrom: [
    'src/**/*.{ts,tsx}',
    '!src/**/*.d.ts',
    '!src/**/__tests__/**',
    '!src/**/__mocks__/**',
    '!src/**/index.ts',
  ],
  coverageReporters: ['text-summary', 'lcov'],
  // The measured floor. Raise it as coverage grows; never lower it.
  coverageThreshold: {
    global: { statements: 26, branches: 22, functions: 24, lines: 26 },
  },
};
