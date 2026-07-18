import { afterEach, describe, expect, it, vi } from 'vitest';
import { getSender } from './types';
import { StubSender } from './stub';
import { SendSmsRoSender } from './sendsms';

afterEach(() => {
vi.unstubAllEnvs();
});

describe('getSender', () => {
it('returns StubSender for development', () => {
  expect(getSender({ APP_ENV: 'development' })).toBeInstanceOf(StubSender);
});

it('returns StubSender for test', () => {
  expect(getSender({ APP_ENV: 'test' })).toBeInstanceOf(StubSender);
});

it('returns StubSender for any unknown or empty APP_ENV (fail-safe)', () => {
  expect(getSender({ APP_ENV: '' })).toBeInstanceOf(StubSender);
  expect(getSender({ APP_ENV: 'preview' })).toBeInstanceOf(StubSender);
  expect(getSender({ APP_ENV: 'PRODUCTION' })).toBeInstanceOf(StubSender); // exact match only
});

it('returns SendSmsRoSender in production when the provider env is complete', () => {
  vi.stubEnv('SENDSMS_USERNAME', 'user');
  vi.stubEnv('SENDSMS_API_KEY', 'key');
  vi.stubEnv('APP_BASE_URL', 'https://policyping.example.com');
  expect(getSender({ APP_ENV: 'production' })).toBeInstanceOf(SendSmsRoSender);
});

it('throws in production when provider env vars are missing (fail fast at startup)', () => {
  vi.stubEnv('SENDSMS_USERNAME', '');
  vi.stubEnv('SENDSMS_API_KEY', 'key');
  vi.stubEnv('APP_BASE_URL', 'https://policyping.example.com');
  expect(() => getSender({ APP_ENV: 'production' })).toThrow(/SENDSMS_USERNAME/);

  vi.stubEnv('SENDSMS_USERNAME', 'user');
  vi.stubEnv('SENDSMS_API_KEY', '');
  expect(() => getSender({ APP_ENV: 'production' })).toThrow(/SENDSMS_API_KEY/);

  vi.stubEnv('SENDSMS_API_KEY', 'key');
  vi.stubEnv('APP_BASE_URL', '');
  expect(() => getSender({ APP_ENV: 'production' })).toThrow(/APP_BASE_URL/);
});
});
