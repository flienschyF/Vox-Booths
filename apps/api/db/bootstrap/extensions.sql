-- MANUAL REVIEW ONLY. Not a versioned migration and never loaded by a command. Run once by the bootstrap operator, after
-- roles.sql and before migration 0008, whose precheck refuses unless pgcrypto is installed in schema "extensions" and
-- usable by vb_owner (0008 uses gen_random_bytes and hmac for staff second factors and tokens).
-- Supabase: the "extensions" schema and pgcrypto already exist; run only the verification query at the end, and run the
-- GRANT only if it reports false (hosted step: needs the owner's written approval).
-- Local disposable clusters: pgcrypto is a trusted extension, so a non-superuser operator with database CREATE can run it.
BEGIN;
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto SCHEMA extensions;
GRANT USAGE ON SCHEMA extensions TO vb_owner;
COMMIT;
-- Verification (read-only):
-- SELECT e.extname, n.nspname, has_schema_privilege('vb_owner', n.oid, 'USAGE') AS owner_usage
--   FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace WHERE e.extname = 'pgcrypto';
