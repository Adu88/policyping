import { describe, expect, it } from 'vitest';
import { normalizePhone, normalizeText } from '../src/lib/normalize';
import { excelSerialToCalDate, parseValabilitate } from '../src/lib/dates';

function show(label: string, val: unknown) {
  expect(`${label}=${JSON.stringify(val)}`).toBe('__SHOW__');
}

describe('probe', () => {
  it('11-digit with extra digit', () => { show('b', normalizePhone('07443248531')); });
  it('phone embedded in sentence', () => { show('c', normalizePhone('sunati 0744324853 va rog')); });
  it('en-dash separator not stripped', () => { show('d', normalizePhone('0744–324853')); });
  it('excel serial 61 exact', () => { show('e', excelSerialToCalDate(61)); });
  it('parseValabilitate start==end still non-null', () => { show('f', parseValabilitate('01/08/2026-01/08/2026')); });
  it('normalizeText idempotency check on mojibake output', () => {
    const once = normalizeText('È˜tefÄƒnescu');
    const twice = normalizeText(once);
    show('g', { once, twice });
  });
  it('normalizeText on already-mixed real diacritic + mojibake-lookalike collision', () => {
    // Does the mojibake table clobber legitimate 'Å' sequences that are not mojibake?
    show('h', normalizeText('ÅSE TEST'));
  });
});
