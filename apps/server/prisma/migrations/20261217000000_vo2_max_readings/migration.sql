-- Daily Garmin VO2 max/fitness metrics from maxmet/daily.
CREATE TABLE "vo2_max_readings" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "connection_id" UUID NOT NULL,
    "provider" "Provider" NOT NULL,
    "date_key" TEXT NOT NULL,
    "sport" TEXT NOT NULL,
    "sub_sport" TEXT,
    "vo2max_precise" DOUBLE PRECISION,
    "vo2max" DOUBLE PRECISION,
    "fitness_age" DOUBLE PRECISION,
    "fitness_age_description" TEXT,
    "max_met_category" INTEGER,
    "raw" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "vo2_max_readings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "vo2_max_readings_user_id_provider_date_key_sport_key" ON "vo2_max_readings"("user_id", "provider", "date_key", "sport");
CREATE INDEX "vo2_max_readings_user_id_date_key_idx" ON "vo2_max_readings"("user_id", "date_key");

ALTER TABLE "vo2_max_readings" ADD CONSTRAINT "vo2_max_readings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "vo2_max_readings" ADD CONSTRAINT "vo2_max_readings_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
