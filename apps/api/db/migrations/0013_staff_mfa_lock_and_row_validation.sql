-- MIGRATION 0013 (Revision 11): staff_mfa_confirm_v2 (counter, lock after 5 wrong codes, returns user_id) and the users
-- row validation trigger (R2 S5). R2 S3 (vb_app timeouts) is in apps/api/db/bootstrap/roles.sql.
-- Applied by the repository runner (apps/api/db/migrate.ts / migrate-pg17.ts) in manifest order. DO NOT APPLY before the
-- backend chain #64-#78 is merged: 0010 revokes direct writes that the previous API still makes. Operator steps between
-- 0009 and 0010 (first Super Admin enrolment, canary reset mail): docs/database/migrations/OPERATOR_STEPS_0008_0013.md.
-- Reverse: docs/database/rollback/0013_staff_mfa_lock_and_row_validation.down.sql.draft.txt (operator script).
-- Design documents named below (IMPLEMENTATION_PLAN.md, MAILER_CONTRACT.md, BACKEND_COORDINATION.md, REVISION_*.md) are in
-- docs/database/proposals/auth/ on branch db/revision-11 (tree 679a2bb6), with the PG17.11 run evidence.

-- 1. Enrollment confirmation with a failure counter (N1) that also returns the user id (N2).
-- Same checks as 0008 staff_mfa_confirm, plus: while the enrollment is locked no code is evaluated; a wrong code is
-- counted, and the fifth wrong code locks the enrollment for 15 minutes (audit row "locked"). A wrong or refused code
-- returns (false, NULL): a token holder learns nothing more than "not confirmed". The count commits with the call, so the
-- API calls this in autocommit, as for open_staff_session. A Super Admin (reset_staff_mfa) or the operator
-- (operator_issue_staff_enrollment) can issue a fresh enrollment, which also clears the counter.
CREATE FUNCTION voxbazaar.staff_mfa_confirm_v2(p_enrollment_token text, p_code text)
  RETURNS TABLE (confirmed boolean, user_id text) LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE m voxbazaar.staff_mfa; st bigint;
BEGIN
  SELECT * INTO m FROM voxbazaar.staff_mfa x
   WHERE x.enrollment_token_hash = voxbazaar.token_hash(coalesce(p_enrollment_token, '')) FOR NO KEY UPDATE;
  IF NOT FOUND OR m.enrollment_expires_at <= now() OR m.secret IS NULL THEN
    RAISE EXCEPTION 'VBX_INVALID_TOKEN: enrollment link is invalid or expired' USING ERRCODE = '42501';
  END IF;
  IF m.locked_until IS NOT NULL AND m.locked_until > now() THEN
    RETURN QUERY SELECT false, NULL::text;
    RETURN;
  END IF;
  IF m.locked_until IS NOT NULL THEN m.failed_attempts := 0; m.locked_until := NULL; END IF;   -- expired lock
  st := voxbazaar.totp_match(m.secret, p_code, m.last_step);
  IF st IS NULL THEN
    UPDATE voxbazaar.staff_mfa x SET failed_attempts = m.failed_attempts + 1,
      locked_until = CASE WHEN m.failed_attempts + 1 >= 5 THEN now() + interval '15 minutes' ELSE NULL END,
      updated_at = now() WHERE x.user_id = m.user_id;
    IF m.failed_attempts + 1 >= 5 THEN
      INSERT INTO voxbazaar.audit_log (actor, action)
      SELECT 'system', 'Staff second factor enrollment locked after 5 failed codes: ' || u.email FROM voxbazaar.users u WHERE u.id = m.user_id;
    END IF;
    RETURN QUERY SELECT false, NULL::text;
    RETURN;
  END IF;
  UPDATE voxbazaar.staff_mfa x SET confirmed_at = now(), last_step = st, enrollment_token_hash = NULL,
    enrollment_expires_at = NULL, failed_attempts = 0, locked_until = NULL, updated_at = now()
   WHERE x.user_id = m.user_id;
  INSERT INTO voxbazaar.audit_log (actor, action) SELECT u.email, 'Staff second factor: confirmed' FROM voxbazaar.users u WHERE u.id = m.user_id;
  RETURN QUERY SELECT true, m.user_id;
END
$fn$;

-- The 0008 form has no counter, so leaving it executable would bypass the lock. Neither main (4fa8e72) nor the backend
-- PR #70 calls it (only test fixtures do), so the API loses nothing. The function itself stays for the reverse draft.
REVOKE EXECUTE ON FUNCTION voxbazaar.staff_mfa_confirm(text, text) FROM vb_app;
GRANT EXECUTE ON FUNCTION voxbazaar.staff_mfa_confirm_v2(text, text) TO vb_app;

-- 2. R2 S5: validate account rows before the constraints do. PostgreSQL reports a CHECK or NOT NULL violation with
-- DETAIL "Failing row contains (...)", listing every column the role can read, password_hash included. This trigger
-- raises VBX_INVALID (22023) with the rule's name only and no DETAIL, for every writer (vb_app and the SECURITY DEFINER
-- functions alike). The constraints stay as the last line. Rows that satisfy them are unaffected.
CREATE FUNCTION voxbazaar.users_validate_row() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE rule text;
BEGIN
  rule := CASE
    WHEN NEW.id IS NULL THEN 'id required'
    WHEN NEW.email IS NULL OR NEW.email <> lower(btrim(NEW.email)) THEN 'users_email_normalized'
    WHEN NEW.password_hash IS NULL OR NEW.password_hash !~ '^[$]argon2id[$]' THEN 'users_password_hash_format'
    WHEN NEW.full_name IS NULL THEN 'full_name required'
    WHEN NEW.role IS NULL OR NEW.role NOT IN ('buyer', 'seller', 'admin') THEN 'users_role_check'
    WHEN NEW.staff_role IS NOT NULL AND NEW.staff_role NOT IN ('super_admin', 'support', 'moderator') THEN 'users_staff_role_check'
    WHEN NEW.status IS NULL OR NEW.status NOT IN ('active', 'disabled') THEN 'users_status_check'
    WHEN (NEW.role = 'admin') <> (NEW.staff_role IS NOT NULL) THEN 'users_staff_role_matches_role'
    WHEN (NEW.role = 'seller') <> (NEW.shop_id IS NOT NULL) THEN 'users_seller_has_shop'
  END;
  IF rule IS NOT NULL THEN
    RAISE EXCEPTION 'VBX_INVALID: account row rejected (%)', rule USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END
$fn$;
CREATE TRIGGER users_validate_row BEFORE INSERT OR UPDATE ON voxbazaar.users
  FOR EACH ROW EXECUTE FUNCTION voxbazaar.users_validate_row();
