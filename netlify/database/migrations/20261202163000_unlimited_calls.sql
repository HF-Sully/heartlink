ALTER TABLE heartlink_realtime_allowlist ADD COLUMN unlimited BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE heartlink_live_sessions ADD COLUMN exempt_from_quota BOOLEAN NOT NULL DEFAULT false;
-- Grant exemptions explicitly in your own deployment; no contact values are included here.
