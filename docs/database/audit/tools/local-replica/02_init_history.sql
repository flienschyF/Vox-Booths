-- Same statements as initialize() in apps/api/db/migration-driver.ts, for a local replica. Run as vb_migrator.
BEGIN;
SET LOCAL ROLE vb_owner;
SET LOCAL search_path = pg_catalog, voxbazaar, pg_temp;
CREATE TABLE IF NOT EXISTS voxbazaar.schema_migrations (
  id text primary key check (id ~ '^[0-9]{4}$'), name text not null unique,
  sha256 char(64) not null check (sha256 ~ '^[a-f0-9]{64}$'),
  applied_at timestamptz not null default now(), applied_by text not null default session_user
);
REVOKE ALL ON TABLE voxbazaar.schema_migrations FROM public, vb_app;
GRANT SELECT ON TABLE voxbazaar.schema_migrations TO vb_app;
COMMIT;
