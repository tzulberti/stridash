-- Garmin metrics surfaced on activity details:
--   performance_condition: first non-null `directPerformanceCondition` reading
--     from the activity chart endpoint (the watch's live Performance Condition)
--   training_status: raw `trainingStatusFeedbackPhrase` from Garmin's daily
--     training-status aggregated endpoint for the activity's local date
-- Neither value exists in the stored raw payloads, so recent activities are
-- backfilled by the Garmin sync pass rather than via SQL from `raw`.

ALTER TABLE "activities" ADD COLUMN "performance_condition" DOUBLE PRECISION;
ALTER TABLE "activities" ADD COLUMN "training_status" TEXT;
