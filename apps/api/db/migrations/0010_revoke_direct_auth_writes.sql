-- MIGRATION 0010: REVOCATION. Apply only after 0008 and 0009 AND after the API release that uses their functions is live.
-- The precheck below refuses until an active Super Admin has confirmed a second factor.
-- Applied by the repository runner (apps/api/db/migrate.ts / migrate-pg17.ts) in manifest order. DO NOT APPLY before the
-- backend chain #64-#78 is merged: 0010 revokes direct writes that the previous API still makes. Operator steps between
-- 0009 and 0010 (first Super Admin enrolment, canary reset mail): docs/database/migrations/OPERATOR_STEPS_0008_0013.md.
-- Reverse: docs/database/rollback/0010_revoke_direct_auth_writes.down.sql.draft.txt (operator script).
-- Design documents named below (IMPLEMENTATION_PLAN.md, MAILER_CONTRACT.md, BACKEND_COORDINATION.md, REVISION_*.md) are in
-- docs/database/proposals/auth/ on branch db/revision-11 (tree 679a2bb6), with the PG17.11 run evidence.
CREATE FUNCTION voxbazaar.migration_0010_precheck() RETURNS void LANGUAGE plpgsql
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
BEGIN
  IF to_regprocedure('voxbazaar.rotate_login_session(text)') IS NULL THEN RAISE EXCEPTION 'VBX_PREREQUISITE: apply 0009 first'; END IF;
  IF NOT EXISTS (SELECT 1 FROM voxbazaar.users u JOIN voxbazaar.staff_mfa m ON m.user_id = u.id AND m.confirmed_at IS NOT NULL
                  WHERE u.staff_role = 'super_admin' AND u.status = 'active') THEN
    RAISE EXCEPTION 'VBX_PREREQUISITE: no active Super Admin has confirmed a second factor; revoking now would lock out administration';
  END IF;
  IF EXISTS (SELECT 1 FROM voxbazaar.users u WHERE u.role = 'admin' AND u.status = 'active' AND NOT EXISTS (
               SELECT 1 FROM voxbazaar.staff_mfa m WHERE m.user_id = u.id AND m.confirmed_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'VBX_PREREQUISITE: some active staff have not confirmed a second factor yet';
  END IF;
  IF EXISTS (SELECT 1 FROM voxbazaar.verifications v WHERE v.status NOT IN ('not_started', 'submitted', 'verified')) THEN
    RAISE EXCEPTION 'VBX_PREREQUISITE: unexpected verification status; review before restricting verification writes';
  END IF;
  IF to_regprocedure('voxbazaar.submit_verification(text,text,jsonb)') IS NULL THEN
    RAISE EXCEPTION 'VBX_PREREQUISITE: submit_verification (0008 revision 6) is missing';
  END IF;
END
$fn$;
SELECT voxbazaar.migration_0010_precheck();

-- AUD-01: accounts. vb_app may create only plain buyers and edit names; everything else goes through 0008 functions.
REVOKE INSERT ON voxbazaar.users FROM vb_app;
GRANT INSERT (id, email, password_hash, full_name, created_at) ON voxbazaar.users TO vb_app;
REVOKE UPDATE (password_hash, role, staff_role, status, shop_id) ON voxbazaar.users FROM vb_app;

-- Cutover (backend amendment, revision 7): sessions and reset links created by today's API (direct token inserts, given a
-- session 'ls_rt_...' by the 0009 trigger or backfill) cannot be trusted as a lineage; they end here, so every user signs
-- in once through the new API. This runs in the maintenance window, after the old API workers are drained.
SELECT voxbazaar.revoke_login_session_row(s.id, 'expired') FROM voxbazaar.login_sessions s WHERE s.revoked_at IS NULL AND left(s.id, 6) = 'ls_rt_';
UPDATE voxbazaar.refresh_tokens SET revoked_at = now() WHERE left(id, 3) = 'pr_' AND revoked_at IS NULL;

-- Sessions and reset tokens: only through 0009 functions.
REVOKE SELECT, INSERT, UPDATE ON voxbazaar.refresh_tokens FROM vb_app;
ALTER TABLE voxbazaar.refresh_tokens ADD CONSTRAINT refresh_tokens_login_has_session CHECK (left(id, 3) <> 'rt_' OR session_id IS NOT NULL);

-- Seller privileges: a shop's review status, the reason shown to the seller and the featured flag are staff decisions
-- (review_shop, 0008). The seller's own "Open Your Shop" insert keeps exactly the columns it uses today.
REVOKE INSERT ON voxbazaar.shops FROM vb_app;
GRANT INSERT (id, slug, owner_id, name, category, city, state, founding) ON voxbazaar.shops TO vb_app;
REVOKE UPDATE (status, status_reason, featured) ON voxbazaar.shops FROM vb_app;
-- Verification (review finding F1): the seller submits only through submit_verification (0008), which refuses once the
-- data is verified; only review_shop marks it verified, and only the submission the reviewer saw. vb_app keeps INSERT of
-- shop_id (the empty row created at "Open Your Shop") and loses every direct UPDATE. The trigger is defence in depth
-- for any future grant: verified data, status and submission time change only inside the owner's functions.
REVOKE INSERT ON voxbazaar.verifications FROM vb_app;
GRANT INSERT (shop_id) ON voxbazaar.verifications TO vb_app;
REVOKE UPDATE ON voxbazaar.verifications FROM vb_app;
REVOKE UPDATE (status, data, submitted_at) ON voxbazaar.verifications FROM vb_app;
CREATE FUNCTION voxbazaar.verifications_guard() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
BEGIN
  IF current_user <> 'vb_owner' THEN
    RAISE EXCEPTION 'VBX_FORBIDDEN: verifications change only through submit_verification and review_shop' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END
$fn$;
CREATE TRIGGER verifications_guard BEFORE UPDATE ON voxbazaar.verifications
  FOR EACH ROW EXECUTE FUNCTION voxbazaar.verifications_guard();
