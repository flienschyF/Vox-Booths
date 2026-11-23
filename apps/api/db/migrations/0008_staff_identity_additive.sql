-- MIGRATION 0008 (AUD-01): staff identity, staff second factor, staff sessions. ADDITIVE: adds rules, tables and functions;
-- revokes nothing, so the previous API keeps working.
-- Applied by the repository runner (apps/api/db/migrate.ts / migrate-pg17.ts) in manifest order. DO NOT APPLY before the
-- backend chain #64-#78 is merged: 0010 revokes direct writes that the previous API still makes. Operator steps between
-- 0009 and 0010 (first Super Admin enrolment, canary reset mail): docs/database/migrations/OPERATOR_STEPS_0008_0013.md.
-- Reverse: docs/database/rollback/0008_staff_identity_additive.down.sql.draft.txt (operator script).
-- Design documents named below (IMPLEMENTATION_PLAN.md, MAILER_CONTRACT.md, BACKEND_COORDINATION.md, REVISION_*.md) are in
-- docs/database/proposals/auth/ on branch db/revision-11 (tree 679a2bb6), with the PG17.11 run evidence.
--
-- Trusted-actor boundary: no privileged function accepts an actor id. The actor is derived inside the database from a
-- STAFF SESSION token, and a staff session can only be opened with a current TOTP code that the database verifies.
-- Only hashes of staff session tokens, enrollment tokens and the TOTP secret's use are stored where vb_app could read
-- them; vb_app can read no table of this migration. Limits (review finding F14): the secret and enrollment links pass
-- THROUGH the API once (staff_mfa_begin returns the secret to show the QR code; staff administration returns the
-- enrollment link), so this protects against SQL injection and data leaks, not against a compromised API process.
-- From 0009 on, a staff session also requires a live login session of the same user (password checked) and ends with it.
--
-- Written for the repository SQL policy (apps/api/db/migration-sql-policy.ts, v2): no DO blocks, no DELETE, no ON
-- CONFLICT, no backslashes, no volatility options, no argument defaults, exact search_path pins. A precheck that must
-- run before any change is a small function called once by SELECT; it stays (no grants) and the reverse draft removes it.

-- 0. Prerequisite: pgcrypto installed in schema "extensions" (as on Supabase) and usable by the migration role.
CREATE FUNCTION voxbazaar.migration_0008_precheck() RETURNS void LANGUAGE plpgsql
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
BEGIN
  IF to_regprocedure('extensions.hmac(bytea,bytea,text)') IS NULL OR to_regprocedure('extensions.gen_random_bytes(integer)') IS NULL THEN
    RAISE EXCEPTION 'VBX_PREREQUISITE: pgcrypto must be installed in schema extensions';
  END IF;
  IF EXISTS (SELECT 1 FROM voxbazaar.users u WHERE u.email <> lower(btrim(u.email))) THEN
    RAISE EXCEPTION 'VBX_PREREQUISITE: % account(s) have an email that is not lower-case and trimmed; fix them first',
      (SELECT count(*) FROM voxbazaar.users u WHERE u.email <> lower(btrim(u.email)));
  END IF;
  IF NOT has_schema_privilege('extensions', 'USAGE')
     OR NOT has_function_privilege('extensions.hmac(bytea,bytea,text)', 'EXECUTE')
     OR NOT has_function_privilege('extensions.gen_random_bytes(integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'VBX_PREREQUISITE: % needs USAGE on schema extensions and EXECUTE on pgcrypto', current_user;
  END IF;
END
$fn$;
SELECT voxbazaar.migration_0008_precheck();

-- 1. Account shape rules (hold for every writer, including the owner). Today's API already satisfies them (C01-C06).
ALTER TABLE voxbazaar.users
  ADD CONSTRAINT users_staff_role_matches_role CHECK ((role = 'admin') = (staff_role IS NOT NULL)),
  ADD CONSTRAINT users_seller_has_shop CHECK ((role = 'seller') = (shop_id IS NOT NULL)),
  ADD CONSTRAINT users_password_hash_format CHECK (password_hash ~ '^[$]argon2id[$]'),
  ADD CONSTRAINT users_email_normalized CHECK (email = lower(btrim(email)));   -- finding F15; the API already lowercases
ALTER TABLE voxbazaar.shops ADD CONSTRAINT shops_id_owner_key UNIQUE (id, owner_id);
ALTER TABLE voxbazaar.users ADD CONSTRAINT users_shop_owned_fk
  FOREIGN KEY (shop_id, id) REFERENCES voxbazaar.shops (id, owner_id) DEFERRABLE INITIALLY DEFERRED;

-- 2. Staff second factor and staff sessions. No privileges for vb_app (default privileges grant nothing).
CREATE TABLE voxbazaar.staff_mfa (
  user_id               text PRIMARY KEY REFERENCES voxbazaar.users(id) ON DELETE CASCADE,
  secret                bytea,                 -- 20 random bytes, set when the staff member opens their enrollment link
  secret_issued_at      timestamptz,
  confirmed_at          timestamptz,
  last_step             bigint NOT NULL DEFAULT 0,  -- highest accepted TOTP step (no code is accepted twice)
  failed_attempts       integer NOT NULL DEFAULT 0,
  locked_until          timestamptz,
  enrollment_token_hash text UNIQUE,
  enrollment_expires_at timestamptz,
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT staff_mfa_secret_size CHECK (secret IS NULL OR octet_length(secret) = 20),
  CONSTRAINT staff_mfa_secret_issued CHECK ((secret IS NULL) = (secret_issued_at IS NULL)),
  CONSTRAINT staff_mfa_confirmed_needs_secret CHECK (confirmed_at IS NULL OR secret IS NOT NULL),
  CONSTRAINT staff_mfa_enrollment_pair CHECK ((enrollment_token_hash IS NULL) = (enrollment_expires_at IS NULL))
);
CREATE TABLE voxbazaar.staff_sessions (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id      text NOT NULL REFERENCES voxbazaar.users(id) ON DELETE CASCADE,
  token_hash   text NOT NULL UNIQUE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL,
  revoked_at   timestamptz,
  CONSTRAINT staff_sessions_window CHECK (expires_at > created_at AND expires_at <= created_at + interval '8 hours')
);
CREATE INDEX staff_sessions_user_idx ON voxbazaar.staff_sessions (user_id) WHERE revoked_at IS NULL;
REVOKE ALL ON voxbazaar.staff_mfa, voxbazaar.staff_sessions FROM PUBLIC;

-- 3. Internal helpers (owner only; not executable by vb_app).
CREATE FUNCTION voxbazaar.token_hash(p_token text) RETURNS text LANGUAGE sql
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $$ SELECT encode(sha256(convert_to(p_token, 'UTF8')), 'hex') $$;

CREATE FUNCTION voxbazaar.new_token() RETURNS text LANGUAGE sql
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $$ SELECT encode(extensions.gen_random_bytes(32), 'hex') $$;

CREATE FUNCTION voxbazaar.base32(p_bytes bytea) RETURNS text LANGUAGE plpgsql
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE alphabet CONSTANT text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; bits text := ''; out text := ''; i int;
BEGIN
  FOR i IN 0 .. octet_length(p_bytes) - 1 LOOP bits := bits || get_byte(p_bytes, i)::bit(8)::text; END LOOP;
  bits := rpad(bits, ((length(bits) + 4) / 5) * 5, '0');
  FOR i IN 0 .. length(bits) / 5 - 1 LOOP
    out := out || substr(alphabet, ('0' || substr(bits, i * 5 + 1, 5))::bit(6)::int + 1, 1);
  END LOOP;
  RETURN out;
END
$fn$;

-- RFC 6238 TOTP, HMAC-SHA1, 30-second steps, 6 digits (verified against the RFC test vectors in run-tests.sh).
CREATE FUNCTION voxbazaar.totp_at(p_secret bytea, p_step bigint) RETURNS text LANGUAGE sql
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $$
  SELECT lpad(((((get_byte(h, o) & 127)::bigint << 24) | (get_byte(h, o + 1)::bigint << 16)
               | (get_byte(h, o + 2)::bigint << 8) | get_byte(h, o + 3)) % 1000000)::text, 6, '0')
  FROM (SELECT extensions.hmac(decode(lpad(to_hex(p_step), 16, '0'), 'hex'), p_secret, 'sha1') AS h) x,
       LATERAL (SELECT get_byte(h, 19) & 15 AS o) y
$$;

-- Returns the accepted step (current step +/- 1, strictly newer than p_last_step) or NULL.
CREATE FUNCTION voxbazaar.totp_match(p_secret bytea, p_code text, p_last_step bigint) RETURNS bigint LANGUAGE sql
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $$
  SELECT s FROM generate_series(floor(extract(epoch FROM clock_timestamp()) / 30)::bigint - 1,
                                floor(extract(epoch FROM clock_timestamp()) / 30)::bigint + 1) s
  WHERE p_code ~ '^[0-9]{6}$' AND s > p_last_step AND voxbazaar.totp_at(p_secret, s) = p_code
  ORDER BY s DESC LIMIT 1
$$;

-- The acting staff member, derived from a staff session token. Idle timeout 30 minutes, absolute 8 hours.
-- Role and status are re-checked on every call, so demotion or disabling takes effect immediately. The permission names
-- and role lists are the same as PERMISSIONS in packages/shared/src/index.ts (run-tests.sh T03 compares them).
CREATE FUNCTION voxbazaar.staff_actor(p_session_token text, p_permission text)
  RETURNS TABLE (actor_id text, actor_email text, actor_staff_role text) LANGUAGE plpgsql
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE s voxbazaar.staff_sessions; a voxbazaar.users; allowed text[];
BEGIN
  allowed := CASE p_permission WHEN 'staff:manage' THEN ARRAY['super_admin']
                               WHEN 'users:manage' THEN ARRAY['super_admin', 'support']
                               WHEN 'sellers:review' THEN ARRAY['super_admin', 'moderator'] END;
  IF allowed IS NULL THEN RAISE EXCEPTION 'VBX_INVALID: unknown permission %', p_permission USING ERRCODE = '22023'; END IF;
  SELECT * INTO s FROM voxbazaar.staff_sessions x
   WHERE x.token_hash = voxbazaar.token_hash(coalesce(p_session_token, '')) FOR NO KEY UPDATE;
  IF NOT FOUND OR s.revoked_at IS NOT NULL OR s.expires_at <= now() OR s.last_used_at < now() - interval '30 minutes' THEN
    RAISE EXCEPTION 'VBX_STAFF_SESSION_INVALID: sign in to Marketplace Admin again' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO a FROM voxbazaar.users x WHERE x.id = s.user_id FOR KEY SHARE;
  IF a.status <> 'active' OR a.role <> 'admin' OR NOT EXISTS (
       SELECT 1 FROM voxbazaar.staff_mfa m WHERE m.user_id = a.id AND m.confirmed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'VBX_STAFF_SESSION_INVALID: account is no longer active staff' USING ERRCODE = '42501';
  END IF;
  IF NOT (a.staff_role = ANY (allowed)) THEN
    RAISE EXCEPTION 'VBX_FORBIDDEN: % may not perform this change', a.staff_role USING ERRCODE = '42501';
  END IF;
  UPDATE voxbazaar.staff_sessions x SET last_used_at = now() WHERE x.id = s.id;
  RETURN QUERY SELECT a.id, a.email, a.staff_role;
END
$fn$;

CREATE FUNCTION voxbazaar.assert_keeps_super_admin(p_target_id text) RETURNS void LANGUAGE plpgsql
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE n bigint;
BEGIN
  PERFORM 1 FROM voxbazaar.users WHERE staff_role = 'super_admin' ORDER BY id FOR NO KEY UPDATE;
  SELECT count(*) INTO n FROM voxbazaar.users u JOIN voxbazaar.staff_mfa m ON m.user_id = u.id AND m.confirmed_at IS NOT NULL
   WHERE u.staff_role = 'super_admin' AND u.status = 'active' AND u.id <> p_target_id;
  IF n = 0 THEN
    RAISE EXCEPTION 'VBX_LAST_SUPER_ADMIN: keep at least one active Super Admin with a second factor' USING ERRCODE = '23514';
  END IF;
END
$fn$;

CREATE FUNCTION voxbazaar.require_reason(p_reason text) RETURNS text LANGUAGE plpgsql
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
BEGIN
  IF p_reason IS NULL OR length(btrim(p_reason)) < 5 OR length(p_reason) > 500 THEN
    RAISE EXCEPTION 'VBX_REASON_REQUIRED: give a reason (5-500 characters)' USING ERRCODE = '22023';
  END IF;
  RETURN btrim(p_reason);
END
$fn$;

-- Revokes every staff session of a user and starts a new second-factor enrollment; returns the one-time link token.
CREATE FUNCTION voxbazaar.issue_staff_enrollment(p_user_id text) RETURNS text LANGUAGE plpgsql
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE t text := voxbazaar.new_token();
BEGIN
  UPDATE voxbazaar.staff_sessions SET revoked_at = now() WHERE user_id = p_user_id AND revoked_at IS NULL;
  -- Callers hold a lock on the users row (or created it in this transaction), so update-then-insert cannot race.
  UPDATE voxbazaar.staff_mfa m SET secret = NULL, secret_issued_at = NULL, confirmed_at = NULL, last_step = 0, failed_attempts = 0,
    locked_until = NULL, enrollment_token_hash = voxbazaar.token_hash(t), enrollment_expires_at = now() + interval '72 hours',
    updated_at = now()
   WHERE m.user_id = p_user_id;
  IF NOT FOUND THEN
    INSERT INTO voxbazaar.staff_mfa (user_id, enrollment_token_hash, enrollment_expires_at)
    VALUES (p_user_id, voxbazaar.token_hash(t), now() + interval '72 hours');
  END IF;
  RETURN t;
END
$fn$;

-- 4. Second factor enrollment and staff sign-in (called by the API for the signed-in staff member).
-- Shows the secret ONCE, to whoever holds the one-time enrollment token (sent to the staff member by email).
CREATE FUNCTION voxbazaar.staff_mfa_begin(p_enrollment_token text)
  RETURNS TABLE (user_id text, secret_base32 text, otpauth_uri text) LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE m voxbazaar.staff_mfa; u voxbazaar.users; sec bytea := extensions.gen_random_bytes(20);
BEGIN
  SELECT * INTO m FROM voxbazaar.staff_mfa WHERE enrollment_token_hash = voxbazaar.token_hash(coalesce(p_enrollment_token, ''))
   FOR NO KEY UPDATE;
  IF NOT FOUND OR m.enrollment_expires_at <= now() OR m.secret IS NOT NULL THEN
    RAISE EXCEPTION 'VBX_INVALID_TOKEN: enrollment link is invalid, expired or already used' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO u FROM voxbazaar.users WHERE id = m.user_id;
  IF u.status <> 'active' OR u.role <> 'admin' THEN
    RAISE EXCEPTION 'VBX_FORBIDDEN: account is not active staff' USING ERRCODE = '42501';
  END IF;
  UPDATE voxbazaar.staff_mfa SET secret = sec, secret_issued_at = now(), updated_at = now() WHERE staff_mfa.user_id = m.user_id;
  INSERT INTO voxbazaar.audit_log (actor, action) VALUES (u.email, 'Staff second factor: enrollment started');
  RETURN QUERY SELECT u.id, voxbazaar.base32(sec),
    'otpauth://totp/VoxBazaar:' || u.email || '?secret=' || voxbazaar.base32(sec) || '&issuer=VoxBazaar&algorithm=SHA1&digits=6&period=30';
END
$fn$;

CREATE FUNCTION voxbazaar.staff_mfa_confirm(p_enrollment_token text, p_code text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE m voxbazaar.staff_mfa; st bigint;
BEGIN
  SELECT * INTO m FROM voxbazaar.staff_mfa WHERE enrollment_token_hash = voxbazaar.token_hash(coalesce(p_enrollment_token, ''))
   FOR NO KEY UPDATE;
  IF NOT FOUND OR m.enrollment_expires_at <= now() OR m.secret IS NULL THEN
    RAISE EXCEPTION 'VBX_INVALID_TOKEN: enrollment link is invalid or expired' USING ERRCODE = '42501';
  END IF;
  st := voxbazaar.totp_match(m.secret, p_code, m.last_step);
  IF st IS NULL THEN RETURN false; END IF;
  UPDATE voxbazaar.staff_mfa SET confirmed_at = now(), last_step = st, enrollment_token_hash = NULL,
    enrollment_expires_at = NULL, failed_attempts = 0, locked_until = NULL, updated_at = now()
   WHERE user_id = m.user_id;
  INSERT INTO voxbazaar.audit_log (actor, action) SELECT email, 'Staff second factor: confirmed' FROM voxbazaar.users WHERE id = m.user_id;
  RETURN true;
END
$fn$;

-- Opens a staff session after the API has verified the password. A wrong code returns no row (and is counted; the
-- count commits, so do not call this inside a larger transaction). Five failures lock the second factor for 15 minutes.
-- 0009 revokes vb_app's EXECUTE on this two-argument form and adds open_staff_session(login_session_id, user_id, code).
CREATE FUNCTION voxbazaar.open_staff_session(p_user_id text, p_code text)
  RETURNS TABLE (session_token text, expires_at timestamptz) LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE u voxbazaar.users; m voxbazaar.staff_mfa; st bigint; t text;
BEGIN
  SELECT * INTO u FROM voxbazaar.users WHERE id = p_user_id FOR KEY SHARE;
  SELECT * INTO m FROM voxbazaar.staff_mfa WHERE staff_mfa.user_id = p_user_id FOR NO KEY UPDATE;
  IF u.id IS NULL OR u.status <> 'active' OR u.role <> 'admin' OR m.user_id IS NULL OR m.confirmed_at IS NULL
     OR (m.locked_until IS NOT NULL AND m.locked_until > now()) THEN
    RETURN;
  END IF;
  -- An expired lock starts a new count (finding F7): one wrong code after a lockout does not lock again at once.
  IF m.locked_until IS NOT NULL THEN m.failed_attempts := 0; m.locked_until := NULL; END IF;
  st := voxbazaar.totp_match(m.secret, p_code, m.last_step);
  IF st IS NULL THEN
    UPDATE voxbazaar.staff_mfa x SET failed_attempts = m.failed_attempts + 1,
      locked_until = CASE WHEN m.failed_attempts + 1 >= 5 THEN now() + interval '15 minutes' ELSE NULL END,
      updated_at = now() WHERE x.user_id = p_user_id;
    IF m.failed_attempts + 1 >= 5 THEN
      INSERT INTO voxbazaar.audit_log (actor, action) VALUES ('system', 'Staff second factor locked after 5 failed codes: ' || u.email);
    END IF;
    RETURN;
  END IF;
  UPDATE voxbazaar.staff_mfa SET last_step = st, failed_attempts = 0, locked_until = NULL, updated_at = now()
   WHERE staff_mfa.user_id = p_user_id;
  t := voxbazaar.new_token();
  INSERT INTO voxbazaar.staff_sessions (user_id, token_hash, expires_at)
  VALUES (p_user_id, voxbazaar.token_hash(t), now() + interval '8 hours');
  INSERT INTO voxbazaar.audit_log (actor, action) VALUES (u.email, 'Staff session opened');
  RETURN QUERY SELECT t, now() + interval '8 hours';
END
$fn$;

CREATE FUNCTION voxbazaar.close_staff_session(p_session_token text) RETURNS void LANGUAGE sql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $$ UPDATE voxbazaar.staff_sessions SET revoked_at = now()
       WHERE token_hash = voxbazaar.token_hash(coalesce(p_session_token, '')) AND revoked_at IS NULL $$;

-- 5. Privileged account administration. Every function takes the caller's staff session token, never an actor id.
CREATE FUNCTION voxbazaar.create_staff_user(p_session_token text, p_id text, p_email text, p_password_hash text,
  p_full_name text, p_staff_role text)
  RETURNS TABLE (user_id text, enrollment_token text) LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE a record; u voxbazaar.users;
BEGIN
  SELECT * INTO a FROM voxbazaar.staff_actor(p_session_token, 'staff:manage');
  IF p_staff_role IS NULL OR p_staff_role NOT IN ('super_admin', 'support', 'moderator') THEN
    RAISE EXCEPTION 'VBX_INVALID: staff role %', coalesce(p_staff_role, '(none)') USING ERRCODE = '22023';
  END IF;
  INSERT INTO voxbazaar.users (id, email, password_hash, full_name, role, staff_role)
  VALUES (p_id, p_email, p_password_hash, p_full_name, 'admin', p_staff_role) RETURNING * INTO u;
  INSERT INTO voxbazaar.audit_log (actor, action) VALUES (a.actor_email, 'Staff created: ' || u.email || ' as ' || p_staff_role);
  RETURN QUERY SELECT u.id, voxbazaar.issue_staff_enrollment(u.id);
END
$fn$;

-- p_staff_role NULL removes staff access. Status is never changed here: a disabled account stays disabled
-- (owner policy: no automatic reactivation); use set_user_status with a reason.
CREATE FUNCTION voxbazaar.set_staff_role(p_session_token text, p_target_id text, p_staff_role text, p_reason text)
  RETURNS TABLE (user_id text, role text, staff_role text, status text, enrollment_token text) LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE a record; t voxbazaar.users; why text := voxbazaar.require_reason(p_reason); enr text;
BEGIN
  SELECT * INTO a FROM voxbazaar.staff_actor(p_session_token, 'staff:manage');
  IF p_target_id = a.actor_id THEN RAISE EXCEPTION 'VBX_SELF_CHANGE: you cannot change your own account' USING ERRCODE = '42501'; END IF;
  IF p_staff_role IS NOT NULL AND p_staff_role NOT IN ('super_admin', 'support', 'moderator') THEN
    RAISE EXCEPTION 'VBX_INVALID: staff role %', p_staff_role USING ERRCODE = '22023';
  END IF;
  -- Lock order (finding F8): all Super Admin rows in id order first, then the target, as assert_keeps_super_admin does.
  PERFORM 1 FROM voxbazaar.users x WHERE x.staff_role = 'super_admin' ORDER BY x.id FOR NO KEY UPDATE;
  SELECT * INTO t FROM voxbazaar.users u WHERE u.id = p_target_id FOR NO KEY UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'VBX_NOT_FOUND: user %', p_target_id USING ERRCODE = 'P0002'; END IF;
  IF p_staff_role IS NULL AND t.role <> 'admin' THEN
    RETURN QUERY SELECT t.id, t.role, t.staff_role, t.status, NULL::text; RETURN;
  END IF;
  IF t.role = 'seller' THEN RAISE EXCEPTION 'VBX_IS_SELLER: seller accounts cannot be staff' USING ERRCODE = '23514'; END IF;
  IF t.staff_role = 'super_admin' AND p_staff_role IS DISTINCT FROM 'super_admin' THEN
    PERFORM voxbazaar.assert_keeps_super_admin(t.id);
  END IF;
  UPDATE voxbazaar.users u SET role = CASE WHEN p_staff_role IS NULL THEN 'buyer' ELSE 'admin' END, staff_role = p_staff_role
   WHERE u.id = t.id RETURNING * INTO t;
  IF p_staff_role IS NULL THEN
    UPDATE voxbazaar.staff_sessions s SET revoked_at = now() WHERE s.user_id = t.id AND s.revoked_at IS NULL;
    UPDATE voxbazaar.staff_mfa m SET secret = NULL, secret_issued_at = NULL, confirmed_at = NULL, last_step = 0, failed_attempts = 0,
      locked_until = NULL, enrollment_token_hash = NULL, enrollment_expires_at = NULL, updated_at = now()
     WHERE m.user_id = t.id;
  ELSIF NOT EXISTS (SELECT 1 FROM voxbazaar.staff_mfa m WHERE m.user_id = t.id AND m.confirmed_at IS NOT NULL) THEN
    enr := voxbazaar.issue_staff_enrollment(t.id);
  END IF;
  INSERT INTO voxbazaar.audit_log (actor, action)
  VALUES (a.actor_email, 'Staff role: ' || t.email || ' -> ' || coalesce(p_staff_role, 'removed') || '. Reason: ' || why);
  RETURN QUERY SELECT t.id, t.role, t.staff_role, t.status, enr;
END
$fn$;

-- Support may change buyer and seller accounts; only a Super Admin may change staff accounts. A reason is required.
-- Disabling revokes every login and staff session in the same transaction.
CREATE FUNCTION voxbazaar.set_user_status(p_session_token text, p_target_id text, p_status text, p_reason text)
  RETURNS TABLE (user_id text, role text, staff_role text, status text) LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE a record; t voxbazaar.users; why text := voxbazaar.require_reason(p_reason);
BEGIN
  SELECT * INTO a FROM voxbazaar.staff_actor(p_session_token, 'users:manage');
  IF p_target_id = a.actor_id THEN RAISE EXCEPTION 'VBX_SELF_CHANGE: you cannot change your own account' USING ERRCODE = '42501'; END IF;
  IF p_status IS NULL OR p_status NOT IN ('active', 'disabled') THEN
    RAISE EXCEPTION 'VBX_INVALID: status %', coalesce(p_status, '(none)') USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM voxbazaar.users x WHERE x.staff_role = 'super_admin' ORDER BY x.id FOR NO KEY UPDATE;   -- lock order (F8)
  SELECT * INTO t FROM voxbazaar.users x WHERE x.id = p_target_id FOR NO KEY UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'VBX_NOT_FOUND: user %', p_target_id USING ERRCODE = 'P0002'; END IF;
  IF t.role = 'admin' AND a.actor_staff_role <> 'super_admin' THEN
    RAISE EXCEPTION 'VBX_FORBIDDEN: only a Super Admin can change a staff account' USING ERRCODE = '42501';
  END IF;
  IF t.staff_role = 'super_admin' AND p_status = 'disabled' THEN PERFORM voxbazaar.assert_keeps_super_admin(t.id); END IF;
  UPDATE voxbazaar.users x SET status = p_status WHERE x.id = t.id RETURNING * INTO t;
  IF p_status = 'disabled' THEN
    UPDATE voxbazaar.refresh_tokens r SET revoked_at = now() WHERE r.user_id = t.id AND r.revoked_at IS NULL;
    UPDATE voxbazaar.staff_sessions x SET revoked_at = now() WHERE x.user_id = t.id AND x.revoked_at IS NULL;
  END IF;
  INSERT INTO voxbazaar.audit_log (actor, action)
  VALUES (a.actor_email, 'User ' || t.email || ' (' || t.role || '): status ' || p_status || '. Reason: ' || why);
  RETURN QUERY SELECT t.id, t.role, t.staff_role, t.status;
END
$fn$;

-- Lost device: a Super Admin restarts another staff member's enrollment (their sessions end immediately).
CREATE FUNCTION voxbazaar.reset_staff_mfa(p_session_token text, p_target_id text, p_reason text) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE a record; t voxbazaar.users; why text := voxbazaar.require_reason(p_reason); enr text;
BEGIN
  SELECT * INTO a FROM voxbazaar.staff_actor(p_session_token, 'staff:manage');
  IF p_target_id = a.actor_id THEN RAISE EXCEPTION 'VBX_SELF_CHANGE: you cannot change your own account' USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM voxbazaar.users x WHERE x.staff_role = 'super_admin' ORDER BY x.id FOR NO KEY UPDATE;   -- lock order (F8)
  SELECT * INTO t FROM voxbazaar.users x WHERE x.id = p_target_id FOR NO KEY UPDATE;
  IF NOT FOUND OR t.role <> 'admin' THEN RAISE EXCEPTION 'VBX_NOT_FOUND: staff user %', p_target_id USING ERRCODE = 'P0002'; END IF;
  IF t.staff_role = 'super_admin' THEN PERFORM voxbazaar.assert_keeps_super_admin(t.id); END IF;
  enr := voxbazaar.issue_staff_enrollment(t.id);
  INSERT INTO voxbazaar.audit_log (actor, action) VALUES (a.actor_email, 'Staff second factor reset: ' || t.email || '. Reason: ' || why);
  RETURN enr;
END
$fn$;

-- 6. Seller privileges.
-- Self-service step of "Open Your Shop": an active buyer becomes the seller of a shop they own. The shop starts as
-- 'pending' and is not visible until staff approve it with review_shop. (Residual, RISK_REGISTER.md RT01: like
-- issue_login_session, this trusts the API's authentication of the user; it cannot touch anyone else's shop.)
CREATE FUNCTION voxbazaar.become_seller(p_user_id text, p_shop_id text)
  RETURNS TABLE (user_id text, role text, shop_id text) LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE u voxbazaar.users;
BEGIN
  SELECT * INTO u FROM voxbazaar.users x WHERE x.id = p_user_id FOR NO KEY UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'VBX_NOT_FOUND: user %', p_user_id USING ERRCODE = 'P0002'; END IF;
  IF u.status <> 'active' OR u.role <> 'buyer' OR u.shop_id IS NOT NULL THEN
    RAISE EXCEPTION 'VBX_NOT_ELIGIBLE: only an active buyer without a shop can become a seller' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM voxbazaar.shops s WHERE s.id = p_shop_id AND s.owner_id = p_user_id) THEN
    RAISE EXCEPTION 'VBX_FORBIDDEN: shop % is not owned by user %', p_shop_id, p_user_id USING ERRCODE = '42501';
  END IF;
  UPDATE voxbazaar.users x SET role = 'seller', shop_id = p_shop_id WHERE x.id = p_user_id RETURNING * INTO u;
  INSERT INTO voxbazaar.audit_log (actor, action) VALUES (u.email, 'Role: became seller of ' || p_shop_id);
  RETURN QUERY SELECT u.id, u.role, u.shop_id;
END
$fn$;

-- Seller identity verification (INFORM Consumers Act data). Self-service step of the seller, like become_seller (the
-- API authenticates the user; residual SH1). The data can be replaced until staff have verified it, never after
-- (review finding F1: after 0010 vb_app has no direct UPDATE on verifications). Returns the digest staff approve.
CREATE FUNCTION voxbazaar.verification_digest(p_data jsonb) RETURNS text LANGUAGE sql
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $$ SELECT encode(sha256(convert_to(coalesce(p_data, 'null'::jsonb)::text, 'UTF8')), 'hex') $$;
CREATE FUNCTION voxbazaar.submit_verification(p_user_id text, p_shop_id text, p_data jsonb)
  RETURNS TABLE (shop_id text, verification_status text, data_digest text) LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE v voxbazaar.verifications;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM voxbazaar.shops s JOIN voxbazaar.users u ON u.id = s.owner_id
                  WHERE s.id = p_shop_id AND s.owner_id = p_user_id AND u.status = 'active') THEN
    RAISE EXCEPTION 'VBX_FORBIDDEN: shop % is not owned by an active user %', p_shop_id, p_user_id USING ERRCODE = '42501';
  END IF;
  IF p_data IS NULL OR jsonb_typeof(p_data) <> 'object' THEN
    RAISE EXCEPTION 'VBX_INVALID: verification data must be an object' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v FROM voxbazaar.verifications x WHERE x.shop_id = p_shop_id FOR NO KEY UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'VBX_NOT_FOUND: verification for shop %', p_shop_id USING ERRCODE = 'P0002'; END IF;
  IF v.status = 'verified' THEN
    RAISE EXCEPTION 'VBX_ALREADY_VERIFIED: verified data can only be changed through Marketplace Admin' USING ERRCODE = '55000';
  END IF;
  UPDATE voxbazaar.verifications x SET status = 'submitted', data = p_data, submitted_at = now() WHERE x.shop_id = p_shop_id RETURNING * INTO v;
  RETURN QUERY SELECT v.shop_id, v.status, voxbazaar.verification_digest(v.data);
END
$fn$;

-- Staff review of a shop (Marketplace Admin, permission sellers:review: Super Admin or Moderator). Replaces the direct
-- UPDATEs in PATCH /api/admin/sellers/:id. p_status NULL leaves the status; p_featured NULL leaves the flag. Rejecting
-- or suspending needs a reason the seller will see (5-500 characters). Approval also marks a submitted verification
-- as verified, but only the submission the reviewer saw: p_verification_digest must equal verification_digest(data)
-- of the current submission (review finding F1), else VBX_STALE. After 0010, vb_app can no longer write
-- shops.status, status_reason, featured, or any verification column.
CREATE FUNCTION voxbazaar.review_shop(p_session_token text, p_shop_id text, p_status text, p_reason text, p_featured boolean,
  p_verification_digest text)
  RETURNS TABLE (shop_id text, shop_status text, shop_status_reason text, shop_featured boolean) LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE a record; sh voxbazaar.shops; why text;
BEGIN
  SELECT * INTO a FROM voxbazaar.staff_actor(p_session_token, 'sellers:review');
  IF p_status IS NULL AND p_featured IS NULL THEN RAISE EXCEPTION 'VBX_INVALID: nothing to change' USING ERRCODE = '22023'; END IF;
  IF p_status IS NOT NULL AND p_status NOT IN ('approved', 'rejected', 'suspended', 'pending') THEN
    RAISE EXCEPTION 'VBX_INVALID: shop status %', p_status USING ERRCODE = '22023';
  END IF;
  IF p_status IN ('rejected', 'suspended') THEN why := voxbazaar.require_reason(p_reason);
  ELSE why := btrim(coalesce(p_reason, ''));
    IF length(why) > 500 THEN RAISE EXCEPTION 'VBX_REASON_REQUIRED: give a reason (5-500 characters)' USING ERRCODE = '22023'; END IF;
  END IF;
  SELECT * INTO sh FROM voxbazaar.shops s WHERE s.id = p_shop_id FOR NO KEY UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'VBX_NOT_FOUND: shop %', p_shop_id USING ERRCODE = 'P0002'; END IF;
  PERFORM 1 FROM voxbazaar.verifications v WHERE v.shop_id = sh.id FOR NO KEY UPDATE;   -- serialise with submit_verification
  IF p_featured IS NOT NULL THEN
    UPDATE voxbazaar.shops s SET featured = p_featured WHERE s.id = sh.id RETURNING * INTO sh;
    INSERT INTO voxbazaar.audit_log (actor, action) VALUES (a.actor_email, 'Shop ' || sh.name || ' featured=' || p_featured);
  END IF;
  IF p_status IS NOT NULL THEN
    UPDATE voxbazaar.shops s SET status = p_status, status_reason = why WHERE s.id = sh.id RETURNING * INTO sh;
    IF p_status = 'approved' AND EXISTS (SELECT 1 FROM voxbazaar.verifications v WHERE v.shop_id = sh.id AND v.status = 'submitted') THEN
      UPDATE voxbazaar.verifications v SET status = 'verified'
       WHERE v.shop_id = sh.id AND v.status = 'submitted' AND voxbazaar.verification_digest(v.data) = coalesce(p_verification_digest, '');
      IF NOT FOUND THEN
        RAISE EXCEPTION 'VBX_STALE: the verification changed since it was reviewed; reload it' USING ERRCODE = '55000';
      END IF;
    END IF;
    INSERT INTO voxbazaar.audit_log (actor, action)
    VALUES (a.actor_email, 'Seller ' || sh.name || ' -> ' || p_status || CASE WHEN why <> '' THEN ' (' || why || ')' ELSE '' END);
  END IF;
  RETURN QUERY SELECT sh.id, sh.status, sh.status_reason, sh.featured;
END
$fn$;

-- (Password reset moved to 0009: links are created by the database and delivered only through the mail outbox.)

-- 7. First Super Admin: OPERATOR ONLY (login vb_migrator, SET ROLE vb_owner; see OPERATOR_PROCEDURE.md). Not executable by vb_app.
CREATE FUNCTION voxbazaar.bootstrap_super_admin(p_id text, p_email text, p_password_hash text, p_full_name text)
  RETURNS TABLE (user_id text, enrollment_token text) LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE u voxbazaar.users;
BEGIN
  IF session_user <> 'vb_migrator' THEN
    RAISE EXCEPTION 'VBX_FORBIDDEN: bootstrap is an operator step (vb_migrator)' USING ERRCODE = '42501';
  END IF;
  LOCK TABLE voxbazaar.users IN SHARE ROW EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM voxbazaar.users WHERE staff_role = 'super_admin') THEN
    RAISE EXCEPTION 'VBX_FORBIDDEN: a Super Admin already exists' USING ERRCODE = '42501';
  END IF;
  INSERT INTO voxbazaar.users (id, email, password_hash, full_name, role, staff_role)
  VALUES (p_id, p_email, p_password_hash, p_full_name, 'admin', 'super_admin') RETURNING * INTO u;
  INSERT INTO voxbazaar.audit_log (actor, action) VALUES ('operator:' || session_user, 'First Super Admin created: ' || u.email);
  RETURN QUERY SELECT u.id, voxbazaar.issue_staff_enrollment(u.id);
END
$fn$;

-- Operator path (no staff session needed), used for:
--   transition: existing staff get their first enrollment link (pass NULL as the reason);
--   recovery:   a staff member who already has a second factor lost it and no Super Admin can help (for example the
--               last Super Admin lost their phone). Requires a reason; their sessions end at once. Needs owner approval.
CREATE FUNCTION voxbazaar.operator_issue_staff_enrollment(p_user_id text, p_reason text) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE u voxbazaar.users; enr text; recovery boolean;
BEGIN
  IF session_user <> 'vb_migrator' THEN
    RAISE EXCEPTION 'VBX_FORBIDDEN: operator step (vb_migrator)' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO u FROM voxbazaar.users x WHERE x.id = p_user_id FOR NO KEY UPDATE;
  IF NOT FOUND OR u.role <> 'admin' OR u.status <> 'active' THEN
    RAISE EXCEPTION 'VBX_NOT_FOUND: active staff user %', p_user_id USING ERRCODE = 'P0002';
  END IF;
  recovery := EXISTS (SELECT 1 FROM voxbazaar.staff_mfa m WHERE m.user_id = p_user_id AND m.confirmed_at IS NOT NULL);
  enr := voxbazaar.issue_staff_enrollment(u.id);
  INSERT INTO voxbazaar.audit_log (actor, action) VALUES ('operator:' || session_user,
    CASE WHEN recovery THEN 'Staff second factor RECOVERY: ' || u.email || '. Reason: ' || voxbazaar.require_reason(p_reason)
         ELSE 'Staff enrollment link issued: ' || u.email END);
  RETURN enr;
END
$fn$;

-- 8. EXECUTE grants. Function EXECUTE is not granted to PUBLIC by default for vb_owner (0004); migration_0008_precheck gets none.
GRANT EXECUTE ON FUNCTION voxbazaar.staff_mfa_begin(text), voxbazaar.staff_mfa_confirm(text, text),
  voxbazaar.open_staff_session(text, text), voxbazaar.close_staff_session(text),
  voxbazaar.create_staff_user(text, text, text, text, text, text), voxbazaar.set_staff_role(text, text, text, text),
  voxbazaar.set_user_status(text, text, text, text), voxbazaar.reset_staff_mfa(text, text, text),
  voxbazaar.become_seller(text, text), voxbazaar.submit_verification(text, text, jsonb),
  voxbazaar.review_shop(text, text, text, text, boolean, text) TO vb_app;
-- bootstrap_super_admin and operator_issue_staff_enrollment(text, text) get no grant: only their owner can run them, i.e. an operator
-- session that logged in as vb_migrator and ran SET ROLE vb_owner (the functions also require session_user = vb_migrator).
