// @vitest-environment jsdom
import { afterEach, describe, it, expect } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { StalenessBanner } from './StalenessBanner';

describe('StalenessBanner', () => {
  afterEach(cleanup); // no vitest globals — RTL auto-cleanup cannot self-register
  it('prompts for the first import when none exists', () => {
    render(<StalenessBanner staleness={{ days: null, level: 'none' }} />);
    const el = screen.getByRole('status');
    expect(el.textContent).toBe('Niciun import încă. Încarcă primul raport de expirări.');
  });

  it('shows singular and today wording', () => {
    const { rerender } = render(<StalenessBanner staleness={{ days: 0, level: 'ok' }} />);
    expect(screen.getByRole('status').textContent).toBe('Ultimul import: azi');
    rerender(<StalenessBanner staleness={{ days: 1, level: 'ok' }} />);
    expect(screen.getByRole('status').textContent).toBe('Ultimul import: acum 1 zi');
  });

  it('shows plural wording for recent imports', () => {
    render(<StalenessBanner staleness={{ days: 4, level: 'ok' }} />);
    expect(screen.getByRole('status').textContent).toBe('Ultimul import: acum 4 zile');
  });

  it('renders a red alert when stale', () => {
    render(<StalenessBanner staleness={{ days: 12, level: 'stale' }} />);
    const el = screen.getByRole('alert');
    expect(el.textContent).toBe('Ultimul import: acum 12 zile — importă un raport nou!');
    expect(el.className).toContain('text-red-700');
  });
});
