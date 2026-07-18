// src/lib/digest.test.ts
import { describe, it, expect } from 'vitest';
import { composeDigest } from './digest';

describe('composeDigest', () => {
it('normal day → Romanian summary with counts', () => {
  const text = composeDigest({ orgId: 'o', due: 13, sent: 12, failed: 1, skipped: 0, deferred: 0 }, { expiringTomorrowNoPhone: 3 });
  expect(text).toContain('12 trimise');
  expect(text).toContain('1 esuata');
  expect(text).toContain('3 expira maine fara telefon valid');
  expect(text).not.toContain('VERIFICATI');
});
it('processed != due → alarm line', () => {
  const text = composeDigest({ orgId: 'o', due: 10, sent: 5, failed: 1, skipped: 1, deferred: 0 }, { expiringTomorrowNoPhone: 0 });
  expect(text).toContain('VERIFICATI: 10 programate, doar 7 procesate');
});
it('quiet day → null (no digest SMS wasted)', () => {
  expect(composeDigest({ orgId: 'o', due: 0, sent: 0, failed: 0, skipped: 0, deferred: 0 }, { expiringTomorrowNoPhone: 0 })).toBeNull();
});
it('deferred day → digest mentions deferral, no alarm', () => {
  const text = composeDigest({ orgId: 'o', due: 4, sent: 0, failed: 0, skipped: 0, deferred: 4 }, { expiringTomorrowNoPhone: 0 });
  expect(text).toContain('4 amanate (fereastra orara)');
  expect(text).not.toContain('VERIFICATI');
});
});
