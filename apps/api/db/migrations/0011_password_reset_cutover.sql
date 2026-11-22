-- MIGRATION 0011: PASSWORD-RESET CUTOVER.
-- Applied by the repository runner (apps/api/db/migrate.ts / migrate-pg17.ts) in manifest order. DO NOT APPLY before the
-- backend chain #64-#78 is merged: 0010 revokes direct writes that the previous API still makes. Operator steps between
-- 0009 and 0010 (first Super Admin enrolment, canary reset mail): docs/database/migrations/OPERATOR_STEPS_0008_0013.md.
-- Reverse: docs/database/rollback/0011_password_reset_cutover.down.sql.draft.txt (operator script).
-- Design documents named below (IMPLEMENTATION_PLAN.md, MAILER_CONTRACT.md, BACKEND_COORDINATION.md, REVISION_*.md) are in
-- docs/database/proposals/auth/ on branch db/revision-11 (tree 679a2bb6), with the PG17.11 run evidence.
--
-- 0009 creates the reset functions without granting them, so vb_app cannot queue reset links while no mail worker
-- delivers them (owner item 4; today's application has no working reset-email worker). This step grants them, and is
-- applied only in the maintenance window of MAILER_CONTRACT.md §6, after:
--   1. the mail worker runs with its own vb_mailer login (MAIL_WORKER_RUNBOOK.md), and
--   2. a canary reset mail, queued by the operator and delivered by that worker, is recorded as sent in the last 24 hours
--      (checked below), and
--   3. the API release that calls request_password_reset / complete_password_reset is deployed behind its flag.
-- Reverse: 0011_password_reset_cutover.down.sql.draft.txt (operator script; revokes the two grants again).
CREATE FUNCTION voxbazaar.migration_0011_precheck() RETURNS void LANGUAGE plpgsql
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
BEGIN
  IF to_regclass('voxbazaar.mail_outbox') IS NULL OR to_regprocedure('voxbazaar.request_password_reset(text)') IS NULL THEN
    RAISE EXCEPTION 'VBX_PREREQUISITE: apply 0009 first';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'refresh_tokens_login_has_session') THEN
    RAISE EXCEPTION 'VBX_PREREQUISITE: apply 0010 first (direct reset-token writes must already be revoked)';
  END IF;
  IF NOT has_function_privilege('vb_mailer', 'voxbazaar.claim_outbox(integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'VBX_PREREQUISITE: vb_mailer cannot claim mail';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM voxbazaar.mail_outbox o WHERE o.template = 'password_reset' AND o.sent_at > now() - interval '24 hours') THEN
    RAISE EXCEPTION 'VBX_PREREQUISITE: no reset mail was delivered by the mail worker in the last 24 hours (send the canary first)';
  END IF;
END
$fn$;
SELECT voxbazaar.migration_0011_precheck();

GRANT EXECUTE ON FUNCTION voxbazaar.request_password_reset(text), voxbazaar.complete_password_reset(text, text) TO vb_app;
