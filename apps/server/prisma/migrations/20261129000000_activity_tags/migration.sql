-- Garmin event classifications are the closest provider equivalent of activity
-- tags ("race", "training", "commute", ...). The list row keeps them under
-- raw.listRow.eventType.typeKey; backfill existing rows from that payload.
ALTER TABLE "activities"
  ADD COLUMN "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

UPDATE "activities"
SET "tags" = ARRAY[("raw"->'listRow'->'eventType'->>'typeKey')]
WHERE "raw"->'listRow'->'eventType'->>'typeKey' IS NOT NULL
  AND "raw"->'listRow'->'eventType'->>'typeKey' NOT IN ('', 'uncategorized');
