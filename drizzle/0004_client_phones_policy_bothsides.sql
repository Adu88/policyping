-- Review fix (Slice A, MEDIUM-4): client_phones policy must verify BOTH sides
-- of the join belong to the caller's org, or a direct-Supabase write could link
-- an own client to another org's phone id. Also corrects the 0001 comment:
-- cron-path (service-role) isolation is covered by cross-org repo tests
-- (repo suites + later C1/F6/F9), not a single dedicated file.
DROP POLICY "client_phones_member_all" ON "client_phones";
--> statement-breakpoint
CREATE POLICY "client_phones_member_all" ON "client_phones"
  FOR ALL TO authenticated
  USING (
    client_id IN (
      SELECT id FROM public.clients
      WHERE org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid())
    )
    AND phone_id IN (
      SELECT id FROM public.contact_phones
      WHERE org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid())
    )
  )
  WITH CHECK (
    client_id IN (
      SELECT id FROM public.clients
      WHERE org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid())
    )
    AND phone_id IN (
      SELECT id FROM public.contact_phones
      WHERE org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid())
    )
  );
