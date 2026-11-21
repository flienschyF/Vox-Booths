-- Negative control for collect.sql (review finding F2). Run as a superuser on a DISPOSABLE replica at state 0011;
-- everything is rolled back. Every change must appear in the diff against baseline-0011.txt (the runner checks C1-C9).
BEGIN;
GRANT SELECT ON voxbazaar.users TO vb_mailer WITH GRANT OPTION;                         -- C1 grant option
ALTER TABLE voxbazaar.verifications DISABLE TRIGGER verifications_guard;               -- C2 disabled trigger
GRANT SELECT ON voxbazaar.staff_mfa TO pg_monitor;                                     -- C3 grantee outside the vb_* roles
ALTER TABLE voxbazaar.reports ENABLE ROW LEVEL SECURITY;                               -- C4 RLS flag and policy
CREATE POLICY vbx_probe ON voxbazaar.reports USING (true);
CREATE OR REPLACE FUNCTION voxbazaar.login_allowed(p_email text) RETURNS boolean LANGUAGE sql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp AS $$ SELECT true $$;              -- C5 changed function body
ALTER ROLE vb_app SET work_mem = '64MB';                                                -- C6 role setting
GRANT SET ON PARAMETER session_replication_role TO vb_app;                             -- C7 parameter ACL
CREATE PUBLICATION vbx_probe FOR TABLE voxbazaar.staff_mfa;                            -- C8 publication
GRANT USAGE ON SCHEMA voxbazaar TO pg_monitor;                                         -- C9 schema grant outside vb_*
\ir collect.sql
ROLLBACK;
