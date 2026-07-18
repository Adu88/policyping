import { getTableConfig } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import {
  callbackTokens,
  clientPhones,
  clients,
  contactPhones,
  importRuns,
  messageEvents,
  messageTemplates,
  policies,
  profiles,
  reminders,
  suppressedPhones,
  vehicles,
  worklistItems,
} from '@/db/schema';

describe('worklist_items matches the contract', () => {
  it('has the contract columns with status defaulting to open', () => {
    const cfg = getTableConfig(worklistItems);
    expect(cfg.name).toBe('worklist_items');
    expect(cfg.columns.map((c) => c.name).sort()).toEqual([
      'created_at',
      'id',
      'kind',
      'org_id',
      'payload',
      'resolved_at',
      'status',
    ]);
    const status = cfg.columns.find((c) => c.name === 'status');
    expect(status?.default).toBe('open');
    const idx = cfg.indexes.find((i) => i.config.name === 'worklist_items_org_status_idx');
    expect(idx).toBeDefined();
  });
});

describe('foreign keys match the contract (also exercises lazy FK thunks for coverage)', () => {
  function fkPairs(table: Parameters<typeof getTableConfig>[0]): string[] {
    return getTableConfig(table)
      .foreignKeys.map((fk) => {
        const ref = fk.reference();
        return `${ref.columns.map((c) => c.name).join(',')}->${getTableConfig(ref.foreignTable as never).name}`;
      })
      .sort();
  }

  it('every org-scoped table references organizations', () => {
    for (const table of [
      clients,
      contactPhones,
      suppressedPhones,
      vehicles,
      policies,
      reminders,
      messageEvents,
      importRuns,
      messageTemplates,
      callbackTokens,
      worklistItems,
      profiles,
    ]) {
      expect(
        fkPairs(table).some((p) => p.startsWith('org_id->organizations')),
        `${getTableConfig(table).name} must FK org_id -> organizations`,
      ).toBe(true);
    }
  });

  it('join and detail tables reference their parents', () => {
    expect(fkPairs(clientPhones)).toEqual(
      expect.arrayContaining(['client_id->clients', 'phone_id->contact_phones']),
    );
    expect(fkPairs(policies)).toEqual(
      expect.arrayContaining(['client_id->clients', 'vehicle_id->vehicles', 'source_import_id->import_runs']),
    );
    expect(fkPairs(reminders)).toEqual(expect.arrayContaining(['policy_id->policies']));
  });
});
