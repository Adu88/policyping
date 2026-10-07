// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { SmsBalanceBadge } from './SmsBalanceBadge';

describe('SmsBalanceBadge', () => {
  afterEach(cleanup);

  it('shows the balance in EUR, not flagged, when above the threshold', () => {
    render(<SmsBalanceBadge balance={9.69324} thresholdEur={3} />);
    const badge = screen.getByText(/Sold SMS:/);
    expect(badge.textContent).toMatch(/9,69\sEUR/);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('flags the balance as an alert when under the threshold', () => {
    render(<SmsBalanceBadge balance={2.5} thresholdEur={3} />);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toMatch(/2,50\sEUR/);
    expect(alert.getAttribute('title')).toContain('reîncarcă');
  });

  it('shows an unavailable state when the balance could not be read', () => {
    render(<SmsBalanceBadge balance={null} thresholdEur={3} />);
    expect(screen.getByText(/indisponibil/)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
