CREATE TABLE heartlink_daily_usage (
  day DATE NOT NULL,
  scope TEXT NOT NULL,
  connections INTEGER NOT NULL DEFAULT 0 CHECK (connections>=0),
  seconds INTEGER NOT NULL DEFAULT 0 CHECK (seconds>=0),
  PRIMARY KEY(day,scope)
);
CREATE TABLE heartlink_live_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES heartlink_user(id),
  provider_id TEXT,
  day DATE NOT NULL,
  seconds INTEGER NOT NULL CHECK (seconds>0),
  state TEXT NOT NULL CHECK (state IN ('preparing','active','ended','failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  connected_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX heartlink_live_user_active ON heartlink_live_sessions(user_id,expires_at) WHERE state IN ('preparing','active');
