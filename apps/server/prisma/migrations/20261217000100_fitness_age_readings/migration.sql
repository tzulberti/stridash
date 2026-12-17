-- Daily Garmin Fitness Age snapshots.
CREATE TABLE "fitness_age_readings" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "connection_id" UUID NOT NULL,
    "provider" "Provider" NOT NULL,
    "date_key" TEXT NOT NULL,
    "chronological_age" INTEGER,
    "fitness_age" DOUBLE PRECISION,
    "achievable_fitness_age" DOUBLE PRECISION,
    "previous_fitness_age" DOUBLE PRECISION,
    "last_updated_at" TIMESTAMPTZ(6),
    "components" JSONB,
    "raw" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "fitness_age_readings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "fitness_age_readings_user_id_provider_date_key_key" ON "fitness_age_readings"("user_id", "provider", "date_key");
CREATE INDEX "fitness_age_readings_user_id_date_key_idx" ON "fitness_age_readings"("user_id", "date_key");

ALTER TABLE "fitness_age_readings" ADD CONSTRAINT "fitness_age_readings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fitness_age_readings" ADD CONSTRAINT "fitness_age_readings_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
