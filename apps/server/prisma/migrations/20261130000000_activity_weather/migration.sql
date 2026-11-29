-- Cached weather samples for an activity (Open-Meteo, 30-minute intervals).
ALTER TABLE "activities" ADD COLUMN "weather" JSONB;
