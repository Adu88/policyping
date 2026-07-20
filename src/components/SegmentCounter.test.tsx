// @vitest-environment jsdom
import { afterEach, describe, it, expect } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { SegmentCounter } from './SegmentCounter';

describe('SegmentCounter', () => {
  afterEach(cleanup);
it('shows 1 segment for a short GSM-7 text after transliteration', () => {
  render(<SegmentCounter text={'Polița RCA expiră pe 06.09.2026'} />);
  expect(screen.getByText(/1 SMS/)).not.toBeNull();
  expect(screen.getByText(/GSM-7/)).not.toBeNull();
});
it('warns in red above 1 segment', () => {
  render(<SegmentCounter text={'x'.repeat(200)} />);
  const el = screen.getByText(/2 SMS/);
  // Warning now uses the semantic destructive (red) theme token.
  expect(el.className).toMatch(/text-destructive/);
});
});
