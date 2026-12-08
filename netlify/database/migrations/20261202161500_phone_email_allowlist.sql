ALTER TABLE heartlink_user ADD COLUMN "phoneNumber" TEXT UNIQUE;
ALTER TABLE heartlink_user ADD COLUMN "phoneNumberVerified" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE heartlink_realtime_allowlist (
 kind TEXT NOT NULL CHECK(kind IN ('phone','email')),
 identifier TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(kind,identifier)
);
-- Public deployments start with an empty allowlist. No accounts or contacts are seeded.
