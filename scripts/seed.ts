import { randomUUID } from 'node:crypto';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { eq } from 'drizzle-orm';
import { callbackTokens, messageTemplates, organizations, profiles } from '../src/db/schema';

// Keep in sync with DEFAULT_TEMPLATE_AUTO / DEFAULT_TEMPLATE_NON_AUTO in
// src/lib/templates/render.ts (Task E1) — {{salut}} is the computed greeting.
const DEFAULT_AUTO =
  '{{salut}} Polita {{tip_polita}} pentru {{nr_inmatriculare}} expira pe {{data_expirare}}. Pentru reinnoire: {{agent_nume}}, {{agent_telefon}}. Pt. dezabonare sunati la {{agent_telefon}}.';
const DEFAULT_NON_AUTO =
  '{{salut}} Polita {{tip_polita}} expira pe {{data_expirare}}. Pentru reinnoire: {{agent_nume}}, {{agent_telefon}}. Pt. dezabonare sunati la {{agent_telefon}}.';

async function main() {
  const url = process.env.SEED_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL missing');
  const sql = postgres(url, { max: 1, prepare: false });
  const db = drizzle(sql);

  const orgName = process.env.SEED_ORG_NAME ?? 'Agenția Cristina';
  const existing = await db
    .select({ id: organizations.id })
    .from(organizations)
    .where(eq(organizations.name, orgName));
  if (existing.length > 0) {
    if (process.env.SEED_USER_ID) {
      await db
        .insert(profiles)
        .values({ userId: process.env.SEED_USER_ID, orgId: existing[0].id, role: 'owner' })
        .onConflictDoNothing();
      console.log('org already seeded:', existing[0].id, '— profile linked to', process.env.SEED_USER_ID);
    } else {
      console.log('org already seeded:', existing[0].id, '— nothing to do (idempotent)');
    }
    await sql.end();
    process.exit(0);
  }

  const [org] = await db
    .insert(organizations)
    .values({
      name: orgName,
      agentDisplayName: process.env.SEED_AGENT_NAME ?? 'Cristina',
      agentPhone: process.env.SEED_AGENT_PHONE ?? null,
      settings: { offsets: [7, 1], sendWindow: { startHour: 9, endHour: 20 } },
    })
    .returning({ id: organizations.id });

  await db.insert(messageTemplates).values([
    { orgId: org.id, variant: 'auto', body: DEFAULT_AUTO },
    { orgId: org.id, variant: 'non_auto', body: DEFAULT_NON_AUTO },
  ]);
  await db.insert(callbackTokens).values({ orgId: org.id, token: randomUUID() });

  if (process.env.SEED_USER_ID) {
    await db.insert(profiles).values({ userId: process.env.SEED_USER_ID, orgId: org.id, role: 'owner' });
    console.log('profile linked to auth user', process.env.SEED_USER_ID);
  } else {
    console.log(
      'NOTE: create the auth user in Supabase (Authentication → Add user), then re-run with SEED_USER_ID=<uuid> to link the profile.',
    );
  }
  console.log('seeded org', org.id);
  await sql.end();
  process.exit(0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
