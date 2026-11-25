-- MANUAL REVIEW ONLY. Not a versioned migration and never loaded by a command.
-- Requires a separately reviewed operator with CREATEROLE, database CREATE, and authority
-- to grant/revoke the new roles and SET ROLE vb_owner (including version-specific ADMIN/SET options).
-- A non-superuser operator is supported; database ownership alone is not sufficient.
-- Do not execute without separate approval.
-- Fresh roles only: existing names cause failure so their attributes/memberships cannot be silently trusted.
-- No passwords or other credentials are created here.
BEGIN;
CREATE ROLE vb_owner NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE vb_migrator LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE vb_app LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
-- Mail worker (0009): its own login, no attribute and no membership (checked by 0009's precheck). Its password is
-- provisioned out of band, separately from vb_app's, and kept only in the worker's secret store.
CREATE ROLE vb_mailer LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
-- PostgreSQL 16+: when a non-superuser with CREATEROLE (Supabase: postgres) runs this file, every role above gets an
-- ADMIN-only membership edge for that operator, granted by the bootstrap superuser; the operator cannot revoke it.
-- Migration 0009 accepts such an edge on vb_mailer ONLY for the operator named here, and refuses any other holder or
-- any INHERIT/SET edge. The operator that ran this bootstrap is recorded in vb_mailer's role comment (a non-superuser
-- cannot set a custom parameter on a role; it can comment on a role it administers). To name another operator, change
-- that comment in the same reviewed form before 0009 runs.
DO $operator$ BEGIN
  EXECUTE format('COMMENT ON ROLE vb_mailer IS %L', 'voxbazaar bootstrap_operator=' || current_user);
END $operator$;
GRANT vb_owner TO vb_migrator;
-- Supabase postgres is not a true superuser; schema authorization requires role membership.
-- This temporary grant is scoped to the bootstrap transaction and removed below.
GRANT vb_owner TO CURRENT_USER;
CREATE SCHEMA voxbazaar AUTHORIZATION vb_owner;
-- NOINHERIT operators must explicitly assume ownership authority for these ACL changes.
SET LOCAL ROLE vb_owner;
SET LOCAL search_path = pg_catalog, voxbazaar, pg_temp;
REVOKE ALL ON SCHEMA voxbazaar FROM PUBLIC;
-- Supabase-specific explicit ACLs are stripped too; global public/auth/storage schemas are untouched.
DO $bootstrap$
DECLARE role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role','authenticator'] LOOP
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA voxbazaar FROM %I', role_name);
    END IF;
  END LOOP;
END
$bootstrap$;
-- Restore the operator identity before revoking its temporary membership or altering login roles.
RESET ROLE;
REVOKE vb_owner FROM CURRENT_USER;
ALTER ROLE vb_app SET search_path = pg_catalog, voxbazaar, pg_temp;
ALTER ROLE vb_migrator SET search_path = pg_catalog, voxbazaar, pg_temp;
-- R2 S3: short server-side limits for the API role, independent of the API's own settings, so a
-- blocked auth call fails fast instead of reaching auto_explain's 10 s threshold with its parameters. Long jobs that
-- connect as vb_app raise their own limits per transaction with SET LOCAL (as the payment monitor does).
ALTER ROLE vb_app SET statement_timeout = '3s';
ALTER ROLE vb_app SET lock_timeout = '3s';
ALTER ROLE vb_app SET idle_in_transaction_session_timeout = '10s';
ALTER ROLE vb_migrator SET idle_in_transaction_session_timeout = '90s';
-- Mail worker (PR #93 review F4, owner decision 2026-11-25): the same pinned search_path and short limits. The worker
-- calls the outbox functions in autocommit; claim_outbox's expiry updates can wait on a row a second worker holds.
ALTER ROLE vb_mailer SET search_path = pg_catalog, voxbazaar, pg_temp;
ALTER ROLE vb_mailer SET statement_timeout = '5s';
ALTER ROLE vb_mailer SET lock_timeout = '3s';
ALTER ROLE vb_mailer SET idle_in_transaction_session_timeout = '10s';
COMMIT;
-- HOSTED COMPATIBILITY REVIEW (not authorization to execute):
-- Supabase managed services rely on PUBLIC CONNECT/TEMP and public-schema USAGE. Leave them intact.
-- Revoking TEMP only from vb_app cannot subtract PUBLIC. Do not guess replacement managed-service grants.
-- Local disposable execution still REQUIRES vb_app TEMP=false, resolved only on its verified private database.
-- Hosted inherited TEMP requires explicit risk approval, actual ACL inspection and a separately reviewed executor.
-- vb_app must retain no application/persistent schema CREATE, database CREATE, ownership or role membership.
-- pg_temp is explicitly LAST to avoid implicit temporary-table shadowing; this is not an ACL or SQL-injection boundary.
-- PG16 creator ADMIN authority can survive REVOKE above. Its operator policy is NOT accepted by this script.
-- See docs/SUPABASE_HOSTED_COMPATIBILITY.md before any future hosted action.
-- Grant CONNECT on the verified database to vb_migrator/vb_app/vb_mailer if not inherited.
-- Provision separate login passwords out of band; never paste credentials into this file or Git.
