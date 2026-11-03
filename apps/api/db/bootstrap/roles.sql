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
GRANT vb_owner TO vb_migrator;
-- Supabase postgres is not a true superuser; schema authorization requires role membership.
-- This temporary grant is scoped to the bootstrap transaction and removed below.
GRANT vb_owner TO CURRENT_USER;
CREATE SCHEMA voxbazaar AUTHORIZATION vb_owner;
-- NOINHERIT operators must explicitly assume ownership authority for these ACL changes.
SET LOCAL ROLE vb_owner;
SET LOCAL search_path = pg_catalog, voxbazaar;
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
ALTER ROLE vb_app SET search_path = pg_catalog, voxbazaar;
ALTER ROLE vb_migrator SET search_path = pg_catalog, voxbazaar;
ALTER ROLE vb_app SET statement_timeout = '30s';
ALTER ROLE vb_app SET lock_timeout = '5s';
ALTER ROLE vb_migrator SET idle_in_transaction_session_timeout = '90s';
COMMIT;
-- REQUIRED SEPARATE DATABASE-WIDE REVIEW (not automatically executable here):
-- PUBLIC normally inherits TEMP on a database. Revoking TEMP only from vb_app cannot subtract PUBLIC.
-- A privileged operator must review REVOKE TEMPORARY ON DATABASE <verified_database> FROM PUBLIC,
-- restore necessary TEMP privileges explicitly to Supabase infrastructure roles, and verify vb_app has neither
-- TEMP nor CREATE on the database or CREATE on public/other schemas. Do not guess service role grants.
-- Grant CONNECT on the verified database to vb_migrator/vb_app if not inherited.
-- Provision separate login passwords out of band; never paste credentials into this file or Git.
