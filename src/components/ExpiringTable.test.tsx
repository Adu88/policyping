// @vitest-environment jsdom
import { afterEach, describe, it, expect } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ExpiringTable } from './ExpiringTable';
import type { ExpiringPolicyRow } from '@/db/repo/policies';

function row(overrides: Partial<ExpiringPolicyRow> = {}): ExpiringPolicyRow {
  return {
    policyId: 'p-1', serie: 'RCA-001', insurer: 'ALLIANZ', type: 'RCA', subtype: null,
    expiryDate: '2026-07-25', clientId: 'c-1', clientName: 'POPESCU ANA',
    plate: 'AG15MVO', vin: 'VIN00000000000001',
    phoneE164: '+40721111111', phoneStatus: 'valid', optedOut: false,
    nextReminderDate: '2026-07-18', nextReminderStatus: 'pending',
    lastReminderDate: null, lastReminderStatus: null,
    ...overrides,
  };
}

describe('ExpiringTable', () => {
  afterEach(cleanup);
  it('shows the Romanian empty state', () => {
    render(<ExpiringTable rows={[]} />);
    expect(screen.getByText('Nicio poliță nu expiră în fereastra selectată.')).not.toBeNull();
  });

  it('renders a policy row with formatted date and scheduled reminder', () => {
    render(<ExpiringTable rows={[row()]} />);
    expect(screen.getByText('POPESCU ANA')).not.toBeNull();
    expect(screen.getByText('25.07.2026')).not.toBeNull();
    expect(screen.getByText('programat 18.07.2026')).not.toBeNull();
    expect(screen.getByText('+40721111111')).not.toBeNull();
  });

  it('shows the last processed status when no reminder is pending (Contactate view)', () => {
    render(
      <ExpiringTable
        rows={[
          row({
            nextReminderDate: null,
            nextReminderStatus: null,
            lastReminderDate: '2026-07-23',
            lastReminderStatus: 'delivered',
          }),
        ]}
      />,
    );
    expect(screen.getByText('livrat 23.07.2026')).not.toBeNull();
  });

  it('accepts a custom empty message', () => {
    render(<ExpiringTable rows={[]} emptyMessage="Nicio poliță expirată." />);
    expect(screen.getByText('Nicio poliță expirată.')).not.toBeNull();
  });

  it('renders missing/suspect phone and opted-out markers', () => {
    render(
      <ExpiringTable
        rows={[
          row({ policyId: 'p-2', phoneE164: null, phoneStatus: 'missing', plate: null, nextReminderDate: null }),
          row({ policyId: 'p-3', phoneE164: '+40777000000', phoneStatus: 'suspect', optedOut: true }),
        ]}
      />,
    );
    expect(screen.getByText('lipsește')).not.toBeNull();
    // Missing phone → the Memento column states it plainly rather than "—".
    expect(screen.getByText('fără telefon')).not.toBeNull();
    // Suspect phone now renders as the number plus "suspect" / "dezabonat" badges.
    expect(screen.getByText('+40777000000')).not.toBeNull();
    expect(screen.getByText('suspect')).not.toBeNull();
    expect(screen.getByText('dezabonat')).not.toBeNull();
    // The missing-phone row still has a "—" for its absent plate.
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(1);
  });
});
