// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from 'vitest';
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
    renewalOutcome: null,
    ...overrides,
  };
}

const noop = async () => {};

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

  it('renders the Tip column as a compact code + discount, without the long description', () => {
    render(
      <ExpiringTable
        rows={[row({ type: 'RCA', subtype: 'Asigurari de raspundere civila auto - 10%' })]}
      />,
    );
    expect(screen.getByText('RCA - 10%')).not.toBeNull();
    expect(screen.queryByText(/Asigurari de raspundere civila auto/)).toBeNull();
  });

  it('omits the Rezultat column when no outcomeAction is given', () => {
    render(<ExpiringTable rows={[row()]} />);
    expect(screen.queryByText('Rezultat')).toBeNull();
    expect(screen.queryByRole('button', { name: /Reînnoit/ })).toBeNull();
  });

  it('renders Reînnoit / Pierdut actions for a pending row when outcomeAction is given', () => {
    render(<ExpiringTable rows={[row()]} outcomeAction={vi.fn(noop)} />);
    expect(screen.getByText('Rezultat')).not.toBeNull();
    expect(screen.getByRole('button', { name: /Reînnoit/ })).not.toBeNull();
    expect(screen.getByRole('button', { name: /Pierdut/ })).not.toBeNull();
  });

  it('shows a "pierdut" badge with win-back (Reînnoit) and undo (Anulează), no Pierdut', () => {
    render(<ExpiringTable rows={[row({ renewalOutcome: 'lost' })]} outcomeAction={vi.fn(noop)} />);
    expect(screen.getByText('pierdut')).not.toBeNull();
    // Offers "Reînnoit" (win-back) and "Anulează" (undo the mark), but no second "Pierdut".
    expect(screen.getByRole('button', { name: /Reînnoit/ })).not.toBeNull();
    expect(screen.getByRole('button', { name: /Anulează/ })).not.toBeNull();
    expect(screen.queryByRole('button', { name: /Pierdut/ })).toBeNull();
  });

  it('shows a "reînnoit" badge and no action buttons for an already-renewed row', () => {
    render(<ExpiringTable rows={[row({ renewalOutcome: 'renewed' })]} outcomeAction={vi.fn(noop)} />);
    expect(screen.getByText('reînnoit')).not.toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
