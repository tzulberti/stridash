-- Revocable public capability links for individual activities. The UUID is
-- the unguessable public token; deleting the row immediately revokes it.
CREATE TABLE "activity_shares" (
    "id" UUID NOT NULL,
    "activity_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activity_shares_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "activity_shares_activity_id_key" ON "activity_shares"("activity_id");
CREATE INDEX "activity_shares_created_at_idx" ON "activity_shares"("created_at");

ALTER TABLE "activity_shares" ADD CONSTRAINT "activity_shares_activity_id_fkey" FOREIGN KEY ("activity_id") REFERENCES "activities"("id") ON DELETE CASCADE ON UPDATE CASCADE;
