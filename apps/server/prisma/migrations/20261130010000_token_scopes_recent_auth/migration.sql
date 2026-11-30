-- API tokens are read-only unless explicitly upgraded; existing tokens are
-- downgraded to read-only because their historical intent is unknown.
ALTER TABLE "api_tokens" ADD COLUMN "scopes" TEXT[] NOT NULL DEFAULT ARRAY['read']::TEXT[];

-- Track the last actual interactive login for each refresh-token family so
-- token rotation does not keep destructive account/token actions "recent".
ALTER TABLE "refresh_tokens" ADD COLUMN "auth_time" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;
UPDATE "refresh_tokens" SET "auth_time" = "created_at";
