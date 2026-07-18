# PolicyPing — Go-Live Runbook

Status legend: ✅ done · ⬜ remaining. Never commit real credentials to this file —
connection strings live in Vercel env vars, GitHub secrets, or inline commands only.

## Connection strings (Supabase project `vrfzcnqnrbyxffuskpak`, Frankfurt)

| Purpose | Host / port | Username form |
|---|---|---|
| Migrations, seed, backups ("session pooler") | `aws-0-eu-central-1.pooler.supabase.com:5432` | `postgres.<project-ref>` |
| Running app — Vercel `DATABASE_URL` ("transaction pooler") | `aws-0-eu-central-1.pooler.supabase.com:6543` | `postgres.<project-ref>` |

⚠️ Do NOT use the direct `db.<ref>.supabase.co` host — it is IPv6-only and
unreachable from most networks. Always use the poolers above.

## 1. Supabase production — ✅ COMPLETE (2026-07-19)

- ✅ Migrations applied: 14 tables, RLS enabled on all, 5 migrations in journal
- ✅ Org seeded: `Agenția Cristina` (id `0788eb71-71f0-48c2-96b9-81a73a425f04`),
  agent phone `+40744367716`, default templates (auto/non_auto), callback token
- ✅ Auth user created and linked as `owner` (profiles row)
- ✅ Private storage bucket `imports` + RLS policy `imports_upload_own_org`
  (authenticated users can upload only under their own org's folder)

Re-run recipe for a future environment:

```bash
DATABASE_URL='<session-pooler-url>' npm run db:migrate
DATABASE_URL='<session-pooler-url>' SEED_ORG_NAME='…' SEED_AGENT_NAME='…' SEED_AGENT_PHONE='+40…' npm run db:seed
# create auth user in Dashboard → Authentication, then:
DATABASE_URL='<session-pooler-url>' SEED_ORG_NAME='…' SEED_USER_ID='<uuid>' npm run db:seed
```

Bucket + policy SQL (SQL editor or psql):

```sql
insert into storage.buckets (id, name, public) values ('imports', 'imports', false)
  on conflict (id) do nothing;
create policy "imports_upload_own_org" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'imports'
    and (storage.foldername(name))[1] in
        (select org_id::text from public.profiles where user_id = auth.uid())
  );
```

## 2. Vercel — ⬜ REMAINING

1. vercel.com → Add New Project → import `Adu88/policyping` (framework auto-detected).
2. Settings → Environment Variables (Production) — set BEFORE first deploy:

| Variable | Value |
|---|---|
| `DATABASE_URL` | transaction-pooler string (port **6543**) |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Settings → API (secret!) |
| `CRON_SECRET` | `openssl rand -hex 32` — Vercel auto-sends it on cron calls |
| `SENDSMS_USERNAME` / `SENDSMS_API_KEY` | from sendsms.ro account (step 3) |
| `APP_BASE_URL` | `https://<project>.vercel.app` — embedded in DLR callback URLs |
| `HEALTHCHECK_PING_URL` | from healthchecks.io (step 4) |
| `APP_ENV` | `production` — anything else = stub sender, no real SMS |
| `SENDSMS_DLR_ALLOWED_IPS` | optional, comma-separated, only if provider publishes ranges |

3. Deploy. `vercel.json` registers the daily cron (07:30 UTC = 09:30/10:30
   Bucharest, inside the 09–20 send window). Hobby plan suffices.

## 3. sendSMS.ro — ⬜ REMAINING

1. Register with the operating company's (SRL) details; top up minimum (~€20 ≈ 500 SMS).
2. Copy API username + key → Vercel vars above.
3. One-time verification (plan Task E3 Step 0): confirm the auth-check action
   name in their docs and run the smoke curl; note DLR source IPs if published.
4. Sender = provider short code (no registration needed; agent name/phone are in
   the message body). After deploy: Setări → „Trimite SMS de test" (goes only to
   the agent's own phone).

## 4. GitHub + healthchecks.io — ⬜ REMAINING

- GitHub repo secret `SUPABASE_DB_URL` = session-pooler string (port 5432) —
  enables the nightly backup workflow (pg_dump + opt-out CSV, 30-day artifacts).
- healthchecks.io: new check `policyping-cron`, period 1 day, grace ~6 h → ping
  URL becomes `HEALTHCHECK_PING_URL`. Alerts the OPERATOR (not the agent) if the
  cron silently stops — the one failure the app cannot self-report.
- CI runs on every push: typecheck → lint → local Supabase → migrations →
  coverage-gated tests (80% thresholds).

## 5. First real use (agent onboarding)

1. Log in → Setări: confirm profile (name + phone), offsets `7, 1`, window 09–20;
   send the test SMS.
2. Ask the broker for an export **starting from TODAY** (not the month boundary) —
   the import warns if the file leaves uncovered days.
3. Upload on Importuri → read the report → „De rezolvat": accept the sub-broker
   suppression suggestion, add the agency's own numbers under „Numere excluse".
4. Weekly routine thereafter: export → upload → clear the worklist. Scheduling,
   sending, retries, delivery tracking and the daily digest are automatic.

## Non-technical

- One-page processing mandate between the operating company and the agent
  (GDPR — the company processes the agent's client data), before real data flows.
- Consider rotating the Supabase DB password after setup (Settings → Database).
