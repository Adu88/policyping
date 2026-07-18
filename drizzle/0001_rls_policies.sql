-- Custom migration: auth FK, grants, RLS enable + org-isolation policies.
-- service_role bypasses RLS (Supabase default) — the cron path is protected
-- by the repository layer's mandatory orgId scoping (see tests/integration/cron-path-isolation.test.ts).

-- Defensive: drop profile rows whose auth user no longer exists (possible on
-- pre-FK databases; no-op on a fresh deploy).
DELETE FROM "profiles" WHERE "user_id" NOT IN (SELECT id FROM auth.users);
--> statement-breakpoint
ALTER TABLE "profiles"
  ADD CONSTRAINT "profiles_user_id_auth_users_fk"
  FOREIGN KEY ("user_id") REFERENCES auth.users("id") ON DELETE CASCADE;
--> statement-breakpoint

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO anon, authenticated;
--> statement-breakpoint
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
--> statement-breakpoint

ALTER TABLE "organizations" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "profiles" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "clients" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "contact_phones" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "client_phones" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "suppressed_phones" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "vehicles" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "policies" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "reminders" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "message_events" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "import_runs" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "message_templates" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "callback_tokens" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY "profiles_self_select" ON "profiles"
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());
--> statement-breakpoint

CREATE POLICY "organizations_member_all" ON "organizations"
  FOR ALL TO authenticated
  USING (id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid()))
  WITH CHECK (id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid()));
--> statement-breakpoint

CREATE POLICY "clients_member_all" ON "clients"
  FOR ALL TO authenticated
  USING (org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid()))
  WITH CHECK (org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid()));
--> statement-breakpoint

CREATE POLICY "contact_phones_member_all" ON "contact_phones"
  FOR ALL TO authenticated
  USING (org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid()))
  WITH CHECK (org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid()));
--> statement-breakpoint

CREATE POLICY "client_phones_member_all" ON "client_phones"
  FOR ALL TO authenticated
  USING (client_id IN (
    SELECT id FROM public.clients
    WHERE org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid())
  ))
  WITH CHECK (client_id IN (
    SELECT id FROM public.clients
    WHERE org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid())
  ));
--> statement-breakpoint

CREATE POLICY "suppressed_phones_member_all" ON "suppressed_phones"
  FOR ALL TO authenticated
  USING (org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid()))
  WITH CHECK (org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid()));
--> statement-breakpoint

CREATE POLICY "vehicles_member_all" ON "vehicles"
  FOR ALL TO authenticated
  USING (org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid()))
  WITH CHECK (org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid()));
--> statement-breakpoint

CREATE POLICY "policies_member_all" ON "policies"
  FOR ALL TO authenticated
  USING (org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid()))
  WITH CHECK (org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid()));
--> statement-breakpoint

CREATE POLICY "reminders_member_all" ON "reminders"
  FOR ALL TO authenticated
  USING (org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid()))
  WITH CHECK (org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid()));
--> statement-breakpoint

CREATE POLICY "message_events_member_all" ON "message_events"
  FOR ALL TO authenticated
  USING (org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid()))
  WITH CHECK (org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid()));
--> statement-breakpoint

CREATE POLICY "import_runs_member_all" ON "import_runs"
  FOR ALL TO authenticated
  USING (org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid()))
  WITH CHECK (org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid()));
--> statement-breakpoint

CREATE POLICY "message_templates_member_all" ON "message_templates"
  FOR ALL TO authenticated
  USING (org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid()))
  WITH CHECK (org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid()));
--> statement-breakpoint

CREATE POLICY "callback_tokens_member_all" ON "callback_tokens"
  FOR ALL TO authenticated
  USING (org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid()))
  WITH CHECK (org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid()));
