-- Privileged-function authorization verifier, revision 6 (read-only catalog checks).
-- Prints one "VIOLATION ..." line per problem, then one "PIN <signature> | <md5 of source>" line per reviewed function,
-- then a final "checked ..." line. Expected: no VIOLATION line, and the PIN lines equal reviewed-functions.txt (the
-- runner compares them). Run as any role:  psql -X -At -f verify-staff-functions.sql
--
-- Why pins (review finding F3): text rules alone can be satisfied by a body that ignores them (a comment that looks like
-- the check, an EXCEPTION handler that swallows it, a DECLARE initializer that runs before it). Every reviewed function's
-- source is therefore pinned by md5: any change to a body needs a new review and an updated reviewed-functions.txt.
-- Rules, for functions in schema voxbazaar that vb_app can execute:
--  R1 no argument whose name mentions "actor" (a caller-supplied actor id is never trusted);
--  R2 every SECURITY DEFINER function is on the reviewed list below BY FULL SIGNATURE (an overload is unreviewed);
--  R3 every SECURITY DEFINER function pins search_path to exactly pg_catalog, voxbazaar, pg_temp;
--  R4 each staff function takes p_session_token first; its first statement is
--     SELECT * INTO a FROM voxbazaar.staff_actor(p_session_token, '<the permission listed for it>');
--     its DECLARE section calls no function except voxbazaar.require_reason (pure validation);
--     its body has no EXCEPTION handler (comments are removed before these checks);
--  R5 staff_actor is not executable by vb_app, and its source is pinned like the others.
WITH reviewed(sig, kind, permission) AS (VALUES
  ('voxbazaar.create_staff_user(text,text,text,text,text,text)', 'staff', 'staff:manage'),
  ('voxbazaar.set_staff_role(text,text,text,text)', 'staff', 'staff:manage'),
  ('voxbazaar.set_user_status(text,text,text,text)', 'staff', 'users:manage'),
  ('voxbazaar.reset_staff_mfa(text,text,text)', 'staff', 'staff:manage'),
  ('voxbazaar.review_shop(text,text,text,text,boolean,text)', 'staff', 'sellers:review'),
  ('voxbazaar.staff_mfa_begin(text)', 'enrollment', NULL), ('voxbazaar.staff_mfa_confirm(text,text)', 'enrollment', NULL),
  ('voxbazaar.open_staff_session(text,text)', 'staff-sign-in', NULL),
  ('voxbazaar.open_staff_session(text,text,text)', 'staff-sign-in', NULL),
  ('voxbazaar.close_staff_session(text)', 'staff-sign-in', NULL),
  ('voxbazaar.become_seller(text,text)', 'self-service', NULL),
  ('voxbazaar.submit_verification(text,text,jsonb)', 'self-service', NULL),
  ('voxbazaar.login_allowed(text)', 'session', NULL), ('voxbazaar.record_login_failure(text)', 'session', NULL),
  ('voxbazaar.issue_verified_login(text,text)', 'session', NULL), ('voxbazaar.rotate_login_session(text)', 'session', NULL),
  ('voxbazaar.logout_session(text)', 'session', NULL), ('voxbazaar.logout_all_sessions(text)', 'session', NULL),
  ('voxbazaar.auth_session_active(text,text)', 'session', NULL), ('voxbazaar.staff_token_bound(text,text,text)', 'session', NULL), ('voxbazaar.session_for_refresh(text)', 'session', NULL),
  ('voxbazaar.request_password_reset(text)', 'reset', NULL), ('voxbazaar.complete_password_reset(text,text)', 'reset', NULL)
), app_fn AS (
  SELECT p.oid, p.proname, replace(p.oid::regprocedure::text, ' ', '') AS sig, p.prosecdef, p.proconfig, p.proargnames, p.prosrc
    FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'voxbazaar' AND pg_catalog.has_function_privilege('vb_app', p.oid, 'EXECUTE')
), body AS (   -- source without -- and /* */ comments, whitespace collapsed, lower case
  SELECT f.*, lower(regexp_replace(regexp_replace(regexp_replace(f.prosrc, '/\*.*?\*/', ' ', 'g'), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) AS src
    FROM app_fn f
), staff AS (
  SELECT b.*, r.permission, split_part(b.src, ' begin ', 1) AS decl, substr(b.src, length(split_part(b.src, ' begin ', 1)) + 8) AS stmts
    FROM body b JOIN reviewed r ON r.sig = b.sig AND r.kind = 'staff'
), v(line) AS (
  SELECT 'VIOLATION R1 ' || sig || ' has an actor argument' FROM app_fn
   WHERE EXISTS (SELECT 1 FROM unnest(coalesce(proargnames, '{}'::text[])) a WHERE a ILIKE '%actor%')
  UNION ALL
  SELECT 'VIOLATION R2 ' || sig || ' is SECURITY DEFINER, executable by vb_app and not on the reviewed list' FROM app_fn
   WHERE prosecdef AND sig NOT IN (SELECT sig FROM reviewed)
  UNION ALL
  SELECT 'VIOLATION R3 ' || sig || ' does not pin search_path exactly' FROM app_fn
   WHERE prosecdef AND NOT coalesce(proconfig, '{}'::text[]) @> ARRAY['search_path=pg_catalog, voxbazaar, pg_temp']
  UNION ALL
  SELECT 'VIOLATION R4 ' || r.sig || ' (staff function) is missing or not executable by vb_app' FROM reviewed r
   WHERE r.kind = 'staff' AND NOT EXISTS (SELECT 1 FROM app_fn f WHERE f.sig = r.sig)
  UNION ALL
  SELECT 'VIOLATION R4 ' || sig || ' does not take p_session_token first' FROM staff WHERE coalesce(proargnames[1], '') <> 'p_session_token'
  UNION ALL
  SELECT 'VIOLATION R4 ' || sig || ' does not derive its actor from the staff session (' || permission || ') first' FROM staff
   WHERE position(('select * into a from voxbazaar.staff_actor(p_session_token, ''' || permission || ''');') IN stmts) <> 1
  UNION ALL
  SELECT 'VIOLATION R4 ' || sig || ' calls a function in DECLARE' FROM staff
   WHERE position('(' IN replace(decl, 'voxbazaar.require_reason(p_reason)', '')) > 0
  UNION ALL
  SELECT 'VIOLATION R4 ' || sig || ' has an EXCEPTION handler' FROM staff WHERE stmts ~ '(^|[^a-z_])exception when '
  UNION ALL
  SELECT 'VIOLATION R5 staff_actor is missing' WHERE to_regprocedure('voxbazaar.staff_actor(text,text)') IS NULL
  UNION ALL
  SELECT 'VIOLATION R5 staff_actor is executable by vb_app'
   WHERE to_regprocedure('voxbazaar.staff_actor(text,text)') IS NOT NULL
     AND pg_catalog.has_function_privilege('vb_app', 'voxbazaar.staff_actor(text,text)', 'EXECUTE')
), pins(line) AS (
  SELECT 'PIN ' || sig || ' | ' || md5(prosrc) FROM app_fn WHERE prosecdef
  UNION ALL
  SELECT 'PIN voxbazaar.staff_actor(text,text) | ' || md5(p.prosrc) FROM pg_catalog.pg_proc p
   WHERE p.oid = to_regprocedure('voxbazaar.staff_actor(text,text)')
)
SELECT line FROM (
  SELECT line, 1 AS k FROM v UNION ALL SELECT line, 2 FROM pins
  UNION ALL
  SELECT format('checked %s functions executable by vb_app (%s SECURITY DEFINER), %s staff functions',
    (SELECT count(*) FROM app_fn), (SELECT count(*) FROM app_fn WHERE prosecdef), (SELECT count(*) FROM reviewed WHERE kind = 'staff')), 3
) x ORDER BY k, line COLLATE "C";
