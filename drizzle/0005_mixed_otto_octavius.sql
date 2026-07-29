ALTER TABLE "policies" ADD COLUMN "renewal_outcome" text;--> statement-breakpoint
ALTER TABLE "policies" ADD COLUMN "outcome_recorded_at" timestamp with time zone;--> statement-breakpoint
-- Backfill: existing renewed policies (broker-marked or auto-detected) carry the outcome.
UPDATE "policies" SET "renewal_outcome" = 'renewed' WHERE "status" = 'renewed';