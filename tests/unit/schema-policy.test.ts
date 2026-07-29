import { getTableConfig } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import {
  callbackTokens,
  importRuns,
  messageEvents,
  messageTemplates,
  policies,
  reminders,
} from '@/db/schema';

function columnNames(table: Parameters<typeof getTableConfig>[0]): string[] {
  return getTableConfig(table)
    .columns.map((c) => c.name)
    .sort();
}

describe('policy-side tables match the contract', () => {
  it('policies has the contract columns and UNIQUE(org_id, insurer, serie)', () => {
    const cfg = getTableConfig(policies);
    expect(cfg.name).toBe('policies');
    expect(columnNames(policies)).toEqual([
      'client_id',
      'expiry_date',
      'id',
      'insurer',
      'issue_date',
      'org_id',
      'outcome_recorded_at',
      'renewal_outcome',
      'serie',
      'source_import_id',
      'start_date',
      'status',
      'subtype',
      'type',
      'vehicle_id',
    ]);
    const uq = cfg.indexes.find((i) => i.config.name === 'policies_org_insurer_serie_uq');
    expect(uq?.config.unique).toBe(true);
  });

  it('reminders has the contract columns with attempts defaulting to 0', () => {
    const cfg = getTableConfig(reminders);
    expect(columnNames(reminders)).toEqual([
      'attempts',
      'channel_used',
      'claimed_at',
      'error',
      'expiry_snapshot',
      'id',
      'offset_days',
      'org_id',
      'policy_id',
      'provider_message_id',
      'scheduled_for',
      'sent_at',
      'skip_reason',
      'status',
    ]);
    const attempts = cfg.columns.find((c) => c.name === 'attempts');
    expect(attempts?.default).toBe(0);
  });

  it('message_events is idempotent on (provider, provider_event_id)', () => {
    const cfg = getTableConfig(messageEvents);
    expect(columnNames(messageEvents)).toEqual([
      'id',
      'org_id',
      'provider',
      'provider_event_id',
      'provider_message_id',
      'received_at',
      'status_raw',
    ]);
    const uq = cfg.indexes.find((i) => i.config.name === 'message_events_provider_event_uq');
    expect(uq?.config.unique).toBe(true);
  });

  it('import_runs has the running-lock partial unique index', () => {
    const cfg = getTableConfig(importRuns);
    expect(columnNames(importRuns)).toEqual([
      'counts',
      'created_at',
      'filename',
      'id',
      'org_id',
      'rejects',
      'report',
      'status',
      'uploaded_by',
    ]);
    const uq = cfg.indexes.find((i) => i.config.name === 'import_runs_org_running_uq');
    expect(uq?.config.unique).toBe(true);
    expect(uq?.config.where).toBeDefined();
  });

  it('message_templates is unique per (org_id, variant)', () => {
    const cfg = getTableConfig(messageTemplates);
    expect(columnNames(messageTemplates)).toEqual(['body', 'id', 'org_id', 'variant']);
    const uq = cfg.indexes.find((i) => i.config.name === 'message_templates_org_variant_uq');
    expect(uq?.config.unique).toBe(true);
  });

  it('callback_tokens is keyed by org_id', () => {
    const cfg = getTableConfig(callbackTokens);
    expect(columnNames(callbackTokens)).toEqual(['org_id', 'token']);
    const orgId = cfg.columns.find((c) => c.name === 'org_id');
    expect(orgId?.primary).toBe(true);
  });
});
