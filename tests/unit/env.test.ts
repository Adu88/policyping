import { describe, expect, it } from 'vitest';

describe('test environment bootstrap', () => {
  it('loads .env.test and forces APP_ENV=test', () => {
    expect(process.env.APP_ENV).toBe('test');
  });

  it('exposes TEST_DATABASE_URL for integration suites', () => {
    expect(process.env.TEST_DATABASE_URL).toMatch(/^postgresql:\/\//);
  });
});
