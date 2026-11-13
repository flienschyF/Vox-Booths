-- Privileged-function authorization verifier (read-only catalog checks). Prints one "VIOLATION ..." line per problem
-- and a final "checked ..." line. Expected: no VIOLATION lines. Run as any role:  psql -X -At -f verify-staff-functions.sql
-- Rules, for functions in schema voxbazaar that vb_app can execute:
--  R1 no argument whose name mentions "actor" (a caller-supplied actor id is never trusted);
--  R2 every SECURITY DEFINER function is on the reviewed list below (a new one needs review and a list update);
--  R3 every SECURITY DEFINER function pins search_path to exactly pg_catalog, voxbazaar, pg_temp;
--  R4 each staff function takes p_session_token as its FIRST argument and derives the actor with
--     voxbazaar.staff_actor(p_session_token, '<permission>') before anything else (first statement of the body);
--  R5 staff_actor itself is not executable by vb_app and re-checks the session (revoked, absolute and idle expiry),
--     active admin status and a CONFIRMED second factor on every call.
WITH reviewed(name, kind) AS (VALUES
  ('create_staff_user', 'staff'), ('set_staff_role', 'staff'), ('set_user_status', 'staff'), ('reset_staff_mfa', 'staff'),
  ('review_shop', 'staff'),
  ('staff_mfa_begin', 'enrollment'), ('staff_mfa_confirm', 'enrollment'), ('open_staff_session', 'staff-sign-in'),
  ('close_staff_session', 'staff-sign-in'), ('become_seller', 'self-service'),
  ('login_allowed', 'session'), ('record_login_failure', 'session'), ('issue_login_session', 'session'),
  ('rotate_login_session', 'session'), ('logout_session', 'session'), ('logout_all_sessions', 'session'),
  ('validate_access_session', 'session'), ('request_password_reset', 'reset'), ('complete_password_reset', 'reset')
), app_fn AS (
  SELECT p.oid, p.proname, p.oid::regprocedure::text AS sig, p.prosecdef, p.proconfig, p.proargnames, p.prosrc
    FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'voxbazaar' AND pg_catalog.has_function_privilege('vb_app', p.oid, 'EXECUTE')
), body AS (   -- body without comments and whitespace runs, lower case
  SELECT f.*, lower(regexp_replace(regexp_replace(f.prosrc, '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) AS src FROM app_fn f
), v(line) AS (
  SELECT 'VIOLATION R1 ' || sig || ' has an actor argument' FROM app_fn
   WHERE EXISTS (SELECT 1 FROM unnest(coalesce(proargnames, '{}'::text[])) a WHERE a ILIKE '%actor%')
  UNION ALL
  SELECT 'VIOLATION R2 ' || sig || ' is SECURITY DEFINER, executable by vb_app and not on the reviewed list' FROM app_fn
   WHERE prosecdef AND proname NOT IN (SELECT name FROM reviewed)
  UNION ALL
  SELECT 'VIOLATION R3 ' || sig || ' does not pin search_path exactly' FROM app_fn
   WHERE prosecdef AND NOT coalesce(proconfig, '{}'::text[]) @> ARRAY['search_path=pg_catalog, voxbazaar, pg_temp']
  UNION ALL
  SELECT 'VIOLATION R4 ' || r.name || ' (staff function) is missing or not executable by vb_app' FROM reviewed r
   WHERE r.kind = 'staff' AND NOT EXISTS (SELECT 1 FROM app_fn f WHERE f.proname = r.name)
  UNION ALL
  SELECT 'VIOLATION R4 ' || b.sig || ' does not take p_session_token first' FROM body b JOIN reviewed r ON r.name = b.proname AND r.kind = 'staff'
   WHERE coalesce(b.proargnames[1], '') <> 'p_session_token'
  UNION ALL
  SELECT 'VIOLATION R4 ' || b.sig || ' does not derive its actor from the staff session first'
    FROM body b JOIN reviewed r ON r.name = b.proname AND r.kind = 'staff'
   WHERE split_part(b.src, ' begin ', 2) !~ '^select \* into a from voxbazaar\.staff_actor\(p_session_token, ''[a-z]+:[a-z]+''\);'
  UNION ALL
  SELECT 'VIOLATION R5 staff_actor is missing' WHERE to_regprocedure('voxbazaar.staff_actor(text,text)') IS NULL
  UNION ALL
  SELECT 'VIOLATION R5 staff_actor is executable by vb_app'
   WHERE to_regprocedure('voxbazaar.staff_actor(text,text)') IS NOT NULL
     AND pg_catalog.has_function_privilege('vb_app', 'voxbazaar.staff_actor(text,text)', 'EXECUTE')
  UNION ALL
  SELECT 'VIOLATION R5 staff_actor does not re-check ' || c FROM pg_catalog.pg_proc p,
         unnest(ARRAY['s.revoked_at is not null', 's.expires_at <= now()', 's.last_used_at < now() - interval ''30 minutes''',
                      'a.status <> ''active''', 'a.role <> ''admin''', 'm.confirmed_at is not null']) c
   WHERE p.oid = to_regprocedure('voxbazaar.staff_actor(text,text)') AND position(c IN lower(p.prosrc)) = 0
)
SELECT line FROM v
UNION ALL
SELECT format('checked %s functions executable by vb_app (%s SECURITY DEFINER), %s staff functions',
  (SELECT count(*) FROM app_fn), (SELECT count(*) FROM app_fn WHERE prosecdef), (SELECT count(*) FROM reviewed WHERE kind = 'staff'));
