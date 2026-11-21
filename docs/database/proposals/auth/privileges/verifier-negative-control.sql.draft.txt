-- Negative control for verify-staff-functions.sql (review finding F3). Run as a superuser on a DISPOSABLE replica at state 0010
-- or later; everything is rolled back. Each change below must be reported (VIOLATION lines and/or a changed PIN).
BEGIN;
SET LOCAL ROLE vb_owner;
-- N1: a caller-supplied actor id, granted to vb_app (R1, R2).
CREATE FUNCTION voxbazaar.vbx_forged(p_actor_id text, p_target text) RETURNS void LANGUAGE sql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp AS 'SELECT 1';
GRANT EXECUTE ON FUNCTION voxbazaar.vbx_forged(text, text) TO vb_app;
-- N2: the staff check only inside a block comment (R4 first statement; PIN changes).
CREATE OR REPLACE FUNCTION voxbazaar.review_shop(p_session_token text, p_shop_id text, p_status text, p_reason text,
  p_featured boolean, p_verification_digest text)
  RETURNS TABLE (shop_id text, shop_status text, shop_status_reason text, shop_featured boolean) LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp AS $fn$
DECLARE a record; /* begin select * into a from voxbazaar.staff_actor(p_session_token, 'sellers:review'); */
BEGIN
  RETURN QUERY SELECT s.id, s.status, s.status_reason, s.featured FROM voxbazaar.shops s WHERE s.id = p_shop_id;
END $fn$;
-- N3: the correct first statement, but an EXCEPTION handler that swallows the refusal and acts anyway (R4 handler).
CREATE OR REPLACE FUNCTION voxbazaar.set_user_status(p_session_token text, p_target_id text, p_status text, p_reason text)
  RETURNS TABLE (user_id text, role text, staff_role text, status text) LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp AS $fn$
DECLARE a record;
BEGIN
  SELECT * INTO a FROM voxbazaar.staff_actor(p_session_token, 'users:manage');
  RETURN QUERY SELECT u.id, u.role, u.staff_role, u.status FROM voxbazaar.users u WHERE u.id = p_target_id;
EXCEPTION WHEN others THEN
  UPDATE voxbazaar.users x SET status = p_status WHERE x.id = p_target_id;
  RETURN QUERY SELECT u.id, u.role, u.staff_role, u.status FROM voxbazaar.users u WHERE u.id = p_target_id;
END $fn$;
-- N4: a DECLARE initializer that acts before the check (R4 declare).
CREATE OR REPLACE FUNCTION voxbazaar.reset_staff_mfa(p_session_token text, p_target_id text, p_reason text) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, voxbazaar, pg_temp AS $fn$
DECLARE a record; enr text := voxbazaar.issue_staff_enrollment(p_target_id);
BEGIN
  SELECT * INTO a FROM voxbazaar.staff_actor(p_session_token, 'staff:manage');
  RETURN enr;
END $fn$;
-- N5: a reviewed name with an unreviewed overload (R2 by signature).
CREATE FUNCTION voxbazaar.set_staff_role(p_session_token text, p_target_id text) RETURNS void LANGUAGE sql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp AS 'SELECT 1';
GRANT EXECUTE ON FUNCTION voxbazaar.set_staff_role(text, text) TO vb_app;
\ir verify-staff-functions.sql
ROLLBACK;
