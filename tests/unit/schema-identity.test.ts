import { getTableConfig } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import {
  clientPhones,
  clients,
  contactPhones,
  organizations,
  profiles,
  suppressedPhones,
  vehicles,
} from '@/db/schema';

function columnNames(table: Parameters<typeof getTableConfig>[0]): string[] {
  return getTableConfig(table)
    .columns.map((c) => c.name)
    .sort();
}

describe('identity tables match the contract', () => {
  it('organizations has the contract columns', () => {
    const cfg = getTableConfig(organizations);
    expect(cfg.name).toBe('organizations');
    expect(columnNames(organizations)).toEqual([
      'agent_display_name',
      'agent_phone',
      'created_at',
      'id',
      'name',
      'settings',
    ]);
  });

  it('profiles has the contract columns', () => {
    const cfg = getTableConfig(profiles);
    expect(cfg.name).toBe('profiles');
    expect(columnNames(profiles)).toEqual(['org_id', 'role', 'user_id']);
  });

  it('clients has the contract columns', () => {
    expect(columnNames(clients)).toEqual([
      'created_at',
      'full_name',
      'id',
      'is_company',
      'normalized_name',
      'org_id',
      'salutation_name',
      'updated_at',
    ]);
  });

  it('contact_phones has the contract columns and per-org e164 uniqueness', () => {
    const cfg = getTableConfig(contactPhones);
    expect(columnNames(contactPhones)).toEqual([
      'e164',
      'id',
      'opted_out',
      'org_id',
      'raw_value',
      'status',
    ]);
    const uq = cfg.indexes.find((i) => i.config.name === 'contact_phones_org_e164_uq');
    expect(uq).toBeDefined();
    expect(uq?.config.unique).toBe(true);
  });

  it('client_phones is a pure join table with a composite primary key', () => {
    const cfg = getTableConfig(clientPhones);
    expect(columnNames(clientPhones)).toEqual(['client_id', 'phone_id']);
    expect(cfg.primaryKeys).toHaveLength(1);
    expect(cfg.primaryKeys[0].columns.map((c) => c.name).sort()).toEqual([
      'client_id',
      'phone_id',
    ]);
  });

  it('suppressed_phones has the contract columns and per-org e164 uniqueness', () => {
    const cfg = getTableConfig(suppressedPhones);
    expect(columnNames(suppressedPhones)).toEqual([
      'added_by',
      'created_at',
      'e164',
      'id',
      'label',
      'org_id',
      'source',
    ]);
    const uq = cfg.indexes.find((i) => i.config.name === 'suppressed_phones_org_e164_uq');
    expect(uq?.config.unique).toBe(true);
  });

  it('vehicles has NO client_id — ownership lives on policies (spec §4)', () => {
    expect(columnNames(vehicles)).toEqual(['id', 'org_id', 'plate', 'vin']);
  });
});
