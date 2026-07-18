GRANT SELECT, INSERT, UPDATE, DELETE ON "worklist_items" TO anon, authenticated;
--> statement-breakpoint
GRANT ALL ON "worklist_items" TO service_role;
--> statement-breakpoint
ALTER TABLE "worklist_items" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "worklist_items_member_all" ON "worklist_items"
  FOR ALL TO authenticated
  USING (org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid()))
  WITH CHECK (org_id IN (SELECT org_id FROM public.profiles WHERE user_id = auth.uid()));
