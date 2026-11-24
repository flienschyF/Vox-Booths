-- MIGRATION 0009: login session lineage, password-reset links, mail outbox. Requires 0008 and the role vb_mailer (bootstrap).
-- Applied by the repository runner (apps/api/db/migrate.ts / migrate-pg17.ts) in manifest order. DO NOT APPLY before the
-- backend chain #64-#78 is merged: 0010 revokes direct writes that the previous API still makes. Operator steps between
-- 0009 and 0010 (first Super Admin enrolment, canary reset mail): docs/database/migrations/OPERATOR_STEPS_0008_0013.md.
-- Reverse: docs/database/rollback/0009_session_lineage_auth_hardening.down.sql.draft.txt (operator script).
-- Design documents named below (IMPLEMENTATION_PLAN.md, MAILER_CONTRACT.md, BACKEND_COORDINATION.md, REVISION_*.md) are in
-- docs/database/proposals/auth/ on branch db/revision-11 (tree 679a2bb6), with the PG17.11 run evidence.
-- ADDITIVE: the previous API keeps working (tests C10-C13, Y01-Y04).
-- Plan, ownership, numbering and rollback: IMPLEMENTATION_PLAN.md; backend contract: BACKEND_COORDINATION.md.
--
-- Closes or narrows, once the API uses these functions and 0010 has revoked direct access:
--   P1 logout-vs-refresh race (backend finding): session lineage (login_sessions), atomic rotation under a lock on the
--      session, server-authoritative logout that also kills tokens issued by a concurrent refresh.
--   Session revocation amendment: every way an account loses access (logout, sign out everywhere, password reset,
--      disable, theft detection, session cap) revokes the login_sessions row, so auth_session_active (the "sid"
--      check on every request) fails at once, and a later re-enable never revives an old session (K24).
--   RT03 (High) password-reset token generation: links are created by the database and handed ONLY to the mail worker.
--      vb_app gets NO execute right on the reset functions here: they are granted by 0011 once the mail worker is live.
--   RT02 / RT04 (Medium): fixed lifetimes and creation time; a token can only be revoked, once.
--   RT01 (High) session minting: NARROWED (Option C, development and validation only; see RISK_REGISTER.md).
-- Password verification stays in the API with Argon2id (owner decision): no plain password ever reaches the database.
--
-- Revision 7: ONE session model, aligned with the backend's session-revocation amendment (PR #64-#66,
-- docs/database/proposals/session-revocation): the backend's names are kept where its code calls them
-- (issue_verified_login, auth_session_active, staff_token_bound), its integrity rules are folded in (immutable session
-- identity, owner and successor foreign keys, revocation on password change, global lock order account -> session ->
-- token), and nothing is added next to it. Compatibility matrix: BACKEND_COMPATIBILITY.md.

CREATE FUNCTION voxbazaar.migration_0009_precheck() RETURNS void LANGUAGE plpgsql
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
BEGIN
  IF to_regprocedure('voxbazaar.staff_actor(text,text)') IS NULL OR to_regprocedure('voxbazaar.review_shop(text,text,text,text,boolean,text)') IS NULL THEN
    RAISE EXCEPTION 'VBX_PREREQUISITE: apply 0008 first';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'vb_mailer') THEN
    RAISE EXCEPTION 'VBX_PREREQUISITE: role vb_mailer must exist (operator bootstrap step)';
  END IF;
  -- Review finding F12: the mail worker's role must be a plain login role, with no inherited or extra powers.
  IF EXISTS (SELECT 1 FROM pg_roles r WHERE r.rolname = 'vb_mailer' AND (r.rolsuper OR r.rolcreatedb OR r.rolcreaterole
               OR r.rolreplication OR r.rolbypassrls OR r.rolinherit OR NOT r.rolcanlogin))
     OR EXISTS (SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.member WHERE r.rolname = 'vb_mailer')
     -- Nobody may use vb_mailer's rights (INHERIT or SET). One exception, owner decision 2026-11-22: an ADMIN-only edge
     -- held by the named migration operator. Since PostgreSQL 16, CREATE ROLE by a non-superuser with CREATEROLE (on
     -- Supabase: postgres) grants the creator ADMIN OPTION on the new role; that edge is granted by the bootstrap
     -- superuser and the creator cannot remove it. It allows administering the role (e.g. its password), not acting as
     -- it. The operator's name is recorded by apps/api/db/bootstrap/roles.sql in vb_mailer's role comment
     -- ("voxbazaar bootstrap_operator=<role>"; default postgres). Any other holder, or any INHERIT/SET edge, is refused.
     OR EXISTS (SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.roleid JOIN pg_roles h ON h.oid = m.member
                 WHERE r.rolname = 'vb_mailer'
                   AND (m.inherit_option OR m.set_option
                        OR h.rolname <> coalesce(substring(shobj_description(r.oid, 'pg_authid') from '^voxbazaar bootstrap_operator=([a-z_][a-z0-9_]*)$'), 'postgres'))) THEN
    RAISE EXCEPTION 'VBX_PREREQUISITE: vb_mailer must be LOGIN NOINHERIT with no other attribute and no role membership';
  END IF;
END
$fn$;
SELECT voxbazaar.migration_0009_precheck();

-- 1. Session lineage. One login_sessions row per sign-in on one device; every refresh token belongs to one.
CREATE TABLE voxbazaar.login_sessions (
  id              text PRIMARY KEY,
  user_id         text NOT NULL REFERENCES voxbazaar.users(id) ON DELETE CASCADE,
  created_at      timestamptz NOT NULL DEFAULT now(),
  last_rotated_at timestamptz NOT NULL DEFAULT now(),
  revoked_at      timestamptz,
  revoked_reason  text,
  CONSTRAINT login_sessions_reason CHECK ((revoked_at IS NULL) = (revoked_reason IS NULL) AND (revoked_reason IS NULL OR revoked_reason IN
    ('logout', 'logout_all', 'password_reset', 'disabled', 'reuse_detected', 'session_cap', 'expired')))
);
CREATE INDEX login_sessions_user_active_idx ON voxbazaar.login_sessions (user_id) WHERE revoked_at IS NULL;
-- Review finding F6: a staff session belongs to one login session (one device, password checked) and ends with it.
-- Staff sessions opened before this migration (none in practice: no API release uses 0008 yet) are ended.
ALTER TABLE voxbazaar.staff_sessions ADD COLUMN login_session_id text REFERENCES voxbazaar.login_sessions(id) ON DELETE CASCADE;
UPDATE voxbazaar.staff_sessions SET revoked_at = now() WHERE revoked_at IS NULL;
ALTER TABLE voxbazaar.staff_sessions ADD CONSTRAINT staff_sessions_bound CHECK (login_session_id IS NOT NULL OR revoked_at IS NOT NULL);
CREATE INDEX staff_sessions_login_idx ON voxbazaar.staff_sessions (login_session_id);
ALTER TABLE voxbazaar.refresh_tokens
  ADD COLUMN session_id  text REFERENCES voxbazaar.login_sessions(id) ON DELETE CASCADE,
  ADD COLUMN replaced_by text;
CREATE INDEX refresh_tokens_session_idx ON voxbazaar.refresh_tokens (session_id);
-- Backfill: every existing login token becomes its own session (pr_ reset tokens have no session).
INSERT INTO voxbazaar.login_sessions (id, user_id, created_at, last_rotated_at, revoked_at, revoked_reason)
SELECT 'ls_' || id, user_id, created_at, created_at, revoked_at, CASE WHEN revoked_at IS NULL THEN NULL ELSE 'expired' END
  FROM voxbazaar.refresh_tokens WHERE left(id, 3) = 'rt_';
UPDATE voxbazaar.refresh_tokens SET session_id = 'ls_' || id WHERE left(id, 3) = 'rt_';
-- Integrity (backend amendment): a token belongs to a session of the SAME user; a successor is a real token with one parent.
ALTER TABLE voxbazaar.login_sessions ADD CONSTRAINT login_sessions_id_user UNIQUE (id, user_id);
ALTER TABLE voxbazaar.refresh_tokens
  ADD CONSTRAINT refresh_tokens_owner_matches_session FOREIGN KEY (session_id, user_id) REFERENCES voxbazaar.login_sessions (id, user_id),
  ADD CONSTRAINT refresh_tokens_successor_exists FOREIGN KEY (replaced_by) REFERENCES voxbazaar.refresh_tokens (id);
CREATE UNIQUE INDEX refresh_tokens_one_parent ON voxbazaar.refresh_tokens (replaced_by) WHERE replaced_by IS NOT NULL;
-- Immutable session identity (backend amendment): id, owner and creation time never change; a revocation is final.
CREATE FUNCTION voxbazaar.login_sessions_guard() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR (OLD.revoked_at IS NOT NULL AND (NEW.revoked_at IS DISTINCT FROM OLD.revoked_at OR NEW.revoked_reason IS DISTINCT FROM OLD.revoked_reason)) THEN
    RAISE EXCEPTION 'VBX_SESSION_IMMUTABLE: a session keeps its identity and a revocation is final' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$fn$;
CREATE TRIGGER login_sessions_guard BEFORE UPDATE ON voxbazaar.login_sessions FOR EACH ROW EXECUTE FUNCTION voxbazaar.login_sessions_guard();

-- 2. Guard (RT02, RT04) and lineage for tokens still inserted directly by today's API (each becomes its own session).
CREATE FUNCTION voxbazaar.refresh_tokens_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := now();
    IF NEW.id !~ '^(rt|pr)_' THEN RAISE EXCEPTION 'VBX_TOKEN_POLICY: unknown token kind %', NEW.id USING ERRCODE = '23514'; END IF;
    IF NEW.revoked_at IS NOT NULL OR NEW.replaced_by IS NOT NULL OR NEW.expires_at <= now() OR NEW.expires_at > now() +
       (CASE WHEN left(NEW.id, 3) = 'pr_' THEN interval '1 hour 5 minutes' ELSE interval '30 days 5 minutes' END) THEN
      RAISE EXCEPTION 'VBX_TOKEN_POLICY: token lifetime outside policy' USING ERRCODE = '23514';
    END IF;
    IF left(NEW.id, 3) = 'pr_' AND NEW.session_id IS NOT NULL THEN
      RAISE EXCEPTION 'VBX_TOKEN_POLICY: reset tokens have no session' USING ERRCODE = '23514';
    END IF;
    IF left(NEW.id, 3) = 'rt_' AND NEW.session_id IS NULL THEN
      INSERT INTO voxbazaar.login_sessions (id, user_id) VALUES ('ls_' || NEW.id, NEW.user_id);
      NEW.session_id := 'ls_' || NEW.id;
    END IF;
  ELSE
    IF NEW.id <> OLD.id OR NEW.user_id <> OLD.user_id OR NEW.token_hash <> OLD.token_hash OR NEW.expires_at <> OLD.expires_at
       OR NEW.created_at <> OLD.created_at OR NEW.session_id IS DISTINCT FROM OLD.session_id
       OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at)
       OR (OLD.replaced_by IS NOT NULL AND NEW.replaced_by IS DISTINCT FROM OLD.replaced_by) THEN
      RAISE EXCEPTION 'VBX_TOKEN_POLICY: a token can only be revoked, once' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END
$fn$;
CREATE TRIGGER refresh_tokens_guard BEFORE INSERT OR UPDATE ON voxbazaar.refresh_tokens
  FOR EACH ROW EXECUTE FUNCTION voxbazaar.refresh_tokens_guard();
REVOKE ALL ON FUNCTION voxbazaar.refresh_tokens_guard() FROM PUBLIC;

-- 3. Sign-in throttle, keyed by the normalised email so unknown and known emails behave the same (no enumeration).
CREATE TABLE voxbazaar.login_throttle (
  email             text PRIMARY KEY,
  failures          integer NOT NULL DEFAULT 0,
  window_started_at timestamptz NOT NULL DEFAULT now(),
  locked_until      timestamptz
);
CREATE TABLE voxbazaar.password_resets (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    text NOT NULL REFERENCES voxbazaar.users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  revoked_at timestamptz,
  CONSTRAINT password_resets_window CHECK (expires_at > created_at AND expires_at <= created_at + interval '1 hour')
);
CREATE INDEX password_resets_user_idx ON voxbazaar.password_resets (user_id, created_at);
CREATE TABLE voxbazaar.mail_outbox (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  to_email   text NOT NULL,
  template   text NOT NULL CONSTRAINT mail_outbox_template CHECK (template IN ('password_reset')),
  payload    jsonb NOT NULL DEFAULT '{}'::jsonb,   -- raw reset token until sent, expired or dead; then cleared
  created_at timestamptz NOT NULL DEFAULT now(),
  claimed_at timestamptz,
  claim_hash text,                                 -- hash of the current lease's claim token (review finding F11)
  attempts   integer NOT NULL DEFAULT 0,
  last_error text,
  sent_at    timestamptz,
  dead_at    timestamptz,                          -- gave up (5 attempts or link expired); never sent
  CONSTRAINT mail_outbox_final CHECK (sent_at IS NULL OR dead_at IS NULL)
);
CREATE INDEX mail_outbox_pending_idx ON voxbazaar.mail_outbox (id) WHERE sent_at IS NULL AND dead_at IS NULL;
REVOKE ALL ON voxbazaar.login_sessions, voxbazaar.login_throttle, voxbazaar.password_resets, voxbazaar.mail_outbox FROM PUBLIC;

-- 4. Internal helpers (owner only).
CREATE FUNCTION voxbazaar.norm_email(p text) RETURNS text LANGUAGE sql
  SET search_path = pg_catalog, voxbazaar, pg_temp AS $$ SELECT lower(btrim(coalesce(p, ''))) $$;

CREATE FUNCTION voxbazaar.revoke_login_session_row(p_session_id text, p_reason text) RETURNS void LANGUAGE sql
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $$
  UPDATE voxbazaar.login_sessions SET revoked_at = now(), revoked_reason = p_reason WHERE id = p_session_id AND revoked_at IS NULL;
  UPDATE voxbazaar.refresh_tokens SET revoked_at = now() WHERE session_id = p_session_id AND revoked_at IS NULL;
  UPDATE voxbazaar.staff_sessions SET revoked_at = now() WHERE login_session_id = p_session_id AND revoked_at IS NULL;
$$;

CREATE FUNCTION voxbazaar.revoke_all_login_sessions(p_user_id text, p_reason text) RETURNS void LANGUAGE sql
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $$
  -- Lock order (review finding F9): the user's live sessions in id order, as logout_all_sessions and issue_verified_login do.
  SELECT 1 FROM voxbazaar.login_sessions WHERE user_id = p_user_id AND revoked_at IS NULL ORDER BY id FOR UPDATE;
  UPDATE voxbazaar.login_sessions SET revoked_at = now(), revoked_reason = p_reason WHERE user_id = p_user_id AND revoked_at IS NULL;
  UPDATE voxbazaar.refresh_tokens SET revoked_at = now() WHERE user_id = p_user_id AND revoked_at IS NULL;
  UPDATE voxbazaar.staff_sessions SET revoked_at = now() WHERE user_id = p_user_id AND revoked_at IS NULL;
$$;

CREATE FUNCTION voxbazaar.new_refresh_token(p_user_id text, p_session_id text)
  RETURNS TABLE (token_id text, raw_token text) LANGUAGE plpgsql
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE raw text := voxbazaar.new_token(); tid text := 'rt_' || substr(voxbazaar.new_token(), 1, 24);
BEGIN
  INSERT INTO voxbazaar.refresh_tokens (id, user_id, token_hash, expires_at, session_id)
  VALUES (tid, p_user_id, voxbazaar.token_hash(raw), now() + interval '30 days', p_session_id);
  RETURN QUERY SELECT tid, raw;
END
$fn$;

-- 5. Sign-in throttle (10 failures per 15 minutes per email). Same behaviour for existing and unknown emails.
CREATE FUNCTION voxbazaar.login_allowed(p_email text) RETURNS boolean LANGUAGE sql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $$ SELECT NOT EXISTS (SELECT 1 FROM voxbazaar.login_throttle WHERE email = voxbazaar.norm_email(p_email) AND locked_until > now()) $$;

CREATE FUNCTION voxbazaar.record_login_failure(p_email text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE e text := voxbazaar.norm_email(p_email); n integer; attempt integer;
BEGIN
  IF e = '' OR length(e) > 320 THEN RETURN; END IF;
  -- Update first; insert only for a new email. Two first failures at once: the loser of the unique race retries the update.
  FOR attempt IN 1 .. 2 LOOP
    UPDATE voxbazaar.login_throttle t SET
      failures = CASE WHEN t.window_started_at < now() - interval '15 minutes' THEN 1 ELSE t.failures + 1 END,
      window_started_at = CASE WHEN t.window_started_at < now() - interval '15 minutes' THEN now() ELSE t.window_started_at END
     WHERE t.email = e RETURNING t.failures INTO n;
    EXIT WHEN FOUND;
    BEGIN
      INSERT INTO voxbazaar.login_throttle (email, failures, window_started_at) VALUES (e, 1, now());
      n := 1;
      EXIT;
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
  END LOOP;
  IF n >= 10 THEN
    UPDATE voxbazaar.login_throttle SET locked_until = now() + interval '15 minutes', failures = 0, window_started_at = now()
     WHERE email = e;
    INSERT INTO voxbazaar.audit_log (actor, action) SELECT 'system', 'Sign-in locked for 15 minutes after 10 failed attempts: ' || u.email
      FROM voxbazaar.users u WHERE u.email = e;
  END IF;
END
$fn$;

-- 6. Sessions. issue_verified_login is called by the API only after its own Argon2id password check succeeded.
-- p_password_hash: the exact users.password_hash the API verified (review finding F10; the backend's
-- issue_verified_login). If the password changed in between (for example a reset completed during this sign-in), it
-- returns NO row and the API answers 401 "sign in again". A concurrency fence, not an RT01 fix: vb_app can read the hash.
CREATE FUNCTION voxbazaar.issue_verified_login(p_user_id text, p_password_hash text)
  RETURNS TABLE (session_id text, refresh_token text) LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE u voxbazaar.users; sid text := 'ls_' || substr(voxbazaar.new_token(), 1, 24); t record;
BEGIN
  SELECT * INTO u FROM voxbazaar.users WHERE id = p_user_id FOR NO KEY UPDATE;
  IF NOT FOUND OR u.status <> 'active' THEN
    RAISE EXCEPTION 'VBX_FORBIDDEN: no session for this account' USING ERRCODE = '42501';
  END IF;
  IF p_password_hash IS DISTINCT FROM u.password_hash THEN RETURN; END IF;
  IF NOT voxbazaar.login_allowed(u.email) THEN
    RAISE EXCEPTION 'VBX_LOCKED: too many failed sign-ins; try again later' USING ERRCODE = '42501';
  END IF;
  UPDATE voxbazaar.login_throttle lt SET failures = 0, locked_until = NULL, window_started_at = now() WHERE lt.email = u.email;
  PERFORM 1 FROM voxbazaar.login_sessions ls WHERE ls.user_id = u.id AND ls.revoked_at IS NULL ORDER BY ls.id FOR UPDATE;   -- lock order (F9)
  PERFORM voxbazaar.revoke_login_session_row(s.id, 'session_cap') FROM (
    SELECT ls.id FROM voxbazaar.login_sessions ls WHERE ls.user_id = u.id AND ls.revoked_at IS NULL
     ORDER BY ls.last_rotated_at DESC, ls.created_at DESC OFFSET 19) s;
  INSERT INTO voxbazaar.login_sessions (id, user_id, created_at, last_rotated_at) VALUES (sid, u.id, clock_timestamp(), clock_timestamp());
  SELECT * INTO t FROM voxbazaar.new_refresh_token(u.id, sid);
  IF u.role = 'admin' THEN INSERT INTO voxbazaar.audit_log (actor, action) VALUES (u.email, 'Staff sign-in'); END IF;
  RETURN QUERY SELECT sid, t.raw_token;
END
$fn$;

-- Atomic rotation. The session row is locked, so a concurrent logout either happens first (rotation refused) or waits
-- and then revokes the whole session, including the token this rotation issued. Presenting an already-rotated token
-- more than 10 seconds after its rotation is treated as theft: the whole session is revoked. Within 10 seconds
-- (two tabs refreshing at once) the late request just gets nothing.
CREATE FUNCTION voxbazaar.rotate_login_session(p_refresh_token text)
  RETURNS TABLE (user_id text, session_id text, refresh_token text) LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE tok voxbazaar.refresh_tokens; ls voxbazaar.login_sessions; u voxbazaar.users; nt record; rotated_at timestamptz;
BEGIN
  SELECT * INTO tok FROM voxbazaar.refresh_tokens r WHERE r.token_hash = voxbazaar.token_hash(coalesce(p_refresh_token, '')) AND left(r.id, 3) = 'rt_';
  IF NOT FOUND OR tok.session_id IS NULL THEN RETURN; END IF;
  PERFORM 1 FROM voxbazaar.users x WHERE x.id = tok.user_id FOR NO KEY UPDATE;      -- lock order: account, session, token
  SELECT * INTO ls FROM voxbazaar.login_sessions s WHERE s.id = tok.session_id FOR UPDATE;
  SELECT * INTO tok FROM voxbazaar.refresh_tokens r WHERE r.id = tok.id;            -- re-read under the session lock
  IF ls.revoked_at IS NOT NULL THEN RETURN; END IF;
  SELECT * INTO u FROM voxbazaar.users x WHERE x.id = tok.user_id;
  IF u.status <> 'active' THEN PERFORM voxbazaar.revoke_login_session_row(ls.id, 'disabled'); RETURN; END IF;
  IF tok.revoked_at IS NOT NULL THEN
    SELECT r.created_at INTO rotated_at FROM voxbazaar.refresh_tokens r WHERE r.id = tok.replaced_by;
    IF tok.replaced_by IS NULL OR rotated_at < now() - interval '10 seconds' THEN
      PERFORM voxbazaar.revoke_login_session_row(ls.id, 'reuse_detected');
      INSERT INTO voxbazaar.audit_log (actor, action) VALUES ('system', 'Refresh token reuse: session ' || ls.id || ' of ' || u.email || ' revoked');
    END IF;
    RETURN;
  END IF;
  IF tok.expires_at <= now() THEN PERFORM voxbazaar.revoke_login_session_row(ls.id, 'expired'); RETURN; END IF;
  SELECT * INTO nt FROM voxbazaar.new_refresh_token(u.id, ls.id);
  UPDATE voxbazaar.refresh_tokens r SET revoked_at = now(), replaced_by = nt.token_id WHERE r.id = tok.id;
  UPDATE voxbazaar.login_sessions s SET last_rotated_at = clock_timestamp() WHERE s.id = ls.id;
  RETURN QUERY SELECT u.id, ls.id, nt.raw_token;
END
$fn$;

-- Server-authoritative logout: accepts the current OR an already-rotated token of the session and revokes the whole
-- session (every token in its lineage, including one issued by a refresh that raced with this logout).
CREATE FUNCTION voxbazaar.logout_session(p_refresh_token text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE sid text;
BEGIN
  SELECT r.session_id INTO sid FROM voxbazaar.refresh_tokens r WHERE r.token_hash = voxbazaar.token_hash(coalesce(p_refresh_token, ''));
  IF sid IS NULL THEN RETURN false; END IF;
  PERFORM 1 FROM voxbazaar.users x WHERE x.id = (SELECT s.user_id FROM voxbazaar.login_sessions s WHERE s.id = sid) FOR NO KEY UPDATE;
  PERFORM 1 FROM voxbazaar.login_sessions WHERE id = sid FOR UPDATE;
  PERFORM voxbazaar.revoke_login_session_row(sid, 'logout');
  RETURN true;
END
$fn$;

CREATE FUNCTION voxbazaar.logout_all_sessions(p_refresh_token text) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE uid text; n integer;
BEGIN
  SELECT r.user_id INTO uid FROM voxbazaar.refresh_tokens r JOIN voxbazaar.login_sessions s ON s.id = r.session_id
   WHERE r.token_hash = voxbazaar.token_hash(coalesce(p_refresh_token, '')) AND s.revoked_at IS NULL;
  IF uid IS NULL THEN RETURN 0; END IF;
  PERFORM 1 FROM voxbazaar.users x WHERE x.id = uid FOR NO KEY UPDATE;             -- lock order: account, session, token
  PERFORM 1 FROM voxbazaar.login_sessions WHERE user_id = uid AND revoked_at IS NULL ORDER BY id FOR UPDATE;
  SELECT count(*) INTO n FROM voxbazaar.login_sessions WHERE user_id = uid AND revoked_at IS NULL;
  PERFORM voxbazaar.revoke_all_login_sessions(uid, 'logout_all');
  UPDATE voxbazaar.staff_sessions SET revoked_at = now() WHERE staff_sessions.user_id = uid AND revoked_at IS NULL;
  RETURN n;
END
$fn$;

-- Access-token revocation (owner requirement: immediate invalidation after logout). Every access token (JWT) carries
-- the session id as claim "sid" next to "sub". On EVERY authenticated request the API calls this function; no row
-- means 401, so a logout, sign-out-everywhere, password reset, disable, reuse detection or session cap ends access
-- tokens at once, not after their 15 minutes. One primary-key lookup plus one users row; returns what requireUser needs.
-- The "sid" check on every authenticated request (backend name and argument order). True only if the account is active,
-- the session is live and still holds an unexpired refresh token, and, for staff accounts, a live staff session bound
-- to THIS login session exists (8 h absolute, 30 min idle, confirmed second factor); that use counts as staff activity.
CREATE FUNCTION voxbazaar.auth_session_active(p_user_id text, p_sid text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE u voxbazaar.users;
BEGIN
  SELECT * INTO u FROM voxbazaar.users x WHERE x.id = p_user_id;
  IF NOT FOUND OR u.status <> 'active' THEN RETURN false; END IF;
  IF NOT EXISTS (SELECT 1 FROM voxbazaar.login_sessions s WHERE s.id = p_sid AND s.user_id = u.id AND s.revoked_at IS NULL)
     OR NOT EXISTS (SELECT 1 FROM voxbazaar.refresh_tokens r WHERE r.session_id = p_sid AND r.revoked_at IS NULL AND r.expires_at > now()) THEN
    RETURN false;
  END IF;
  IF u.role = 'admin' THEN
    UPDATE voxbazaar.staff_sessions x SET last_used_at = now()
     WHERE x.login_session_id = p_sid AND x.user_id = u.id AND x.revoked_at IS NULL AND x.expires_at > now()
       AND x.last_used_at > now() - interval '30 minutes'
       AND EXISTS (SELECT 1 FROM voxbazaar.staff_mfa m WHERE m.user_id = u.id AND m.confirmed_at IS NOT NULL);
    IF NOT FOUND THEN RETURN false; END IF;
  END IF;
  RETURN true;
END
$fn$;

-- Backend helper (PR #64 lib/auth.ts sessionIdentity, revision 8): the session of a live refresh token, if that session
-- passes the same check as an access token. Read-only apart from auth_session_active's staff activity stamp.
CREATE FUNCTION voxbazaar.session_for_refresh(p_refresh_token text) RETURNS TABLE (user_id text, session_id text) LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE r voxbazaar.refresh_tokens;
BEGIN
  SELECT * INTO r FROM voxbazaar.refresh_tokens x WHERE x.token_hash = voxbazaar.token_hash(coalesce(p_refresh_token, '')) AND left(x.id, 3) = 'rt_';
  IF NOT FOUND OR r.revoked_at IS NOT NULL OR r.expires_at <= now() OR r.session_id IS NULL THEN RETURN; END IF;
  IF voxbazaar.auth_session_active(r.user_id, r.session_id) THEN RETURN QUERY SELECT r.user_id, r.session_id; END IF;
END
$fn$;

-- Backend helper for Marketplace Admin routes: the staff token belongs to the caller's CURRENT login session.
CREATE FUNCTION voxbazaar.staff_token_bound(p_user_id text, p_sid text, p_staff_token text) RETURNS boolean LANGUAGE sql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $$
  SELECT EXISTS (SELECT 1 FROM voxbazaar.staff_sessions x JOIN voxbazaar.login_sessions s ON s.id = x.login_session_id
                  WHERE x.login_session_id = p_sid AND x.user_id = p_user_id AND s.user_id = p_user_id AND s.revoked_at IS NULL
                    AND x.token_hash = voxbazaar.token_hash(coalesce(p_staff_token, '')) AND x.revoked_at IS NULL
                    AND x.expires_at > now() AND x.last_used_at > now() - interval '30 minutes')
$$;

-- 7. Password reset through the mail outbox (RT03). The API never receives the link.
CREATE FUNCTION voxbazaar.request_password_reset(p_email text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE u voxbazaar.users; t text;
BEGIN
  SELECT * INTO u FROM voxbazaar.users WHERE email = voxbazaar.norm_email(p_email) FOR NO KEY UPDATE;
  IF u.id IS NULL OR (SELECT count(*) FROM voxbazaar.password_resets WHERE user_id = u.id AND created_at > now() - interval '1 hour') >= 3 THEN
    RETURN;   -- unknown email or limit reached: same (empty) result, nothing queued
  END IF;
  UPDATE voxbazaar.password_resets SET revoked_at = now() WHERE user_id = u.id AND used_at IS NULL AND revoked_at IS NULL;
  t := voxbazaar.new_token();
  INSERT INTO voxbazaar.password_resets (user_id, token_hash, expires_at) VALUES (u.id, voxbazaar.token_hash(t), now() + interval '1 hour');
  INSERT INTO voxbazaar.mail_outbox (to_email, template, payload) VALUES (u.email, 'password_reset', jsonb_build_object('token', t));
END
$fn$;

-- The API hashes the new password with Argon2id as today and passes only the hash.
CREATE FUNCTION voxbazaar.complete_password_reset(p_token text, p_password_hash text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE uid text; e text;
BEGIN
  IF p_password_hash IS NULL OR p_password_hash !~ '^[$]argon2id[$]v=19[$]m=[0-9]+,t=[0-9]+,p=[0-9]+[$][A-Za-z0-9+/]+[$][A-Za-z0-9+/]+$' THEN
    RAISE EXCEPTION 'VBX_INVALID: password hash must be an Argon2id PHC string' USING ERRCODE = '22023';
  END IF;
  SELECT r.user_id INTO uid FROM voxbazaar.password_resets r WHERE r.token_hash = voxbazaar.token_hash(coalesce(p_token, ''));
  IF uid IS NULL THEN RAISE EXCEPTION 'VBX_INVALID_TOKEN: reset link is invalid or expired' USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM voxbazaar.users x WHERE x.id = uid FOR NO KEY UPDATE;                -- lock order: account first
  UPDATE voxbazaar.password_resets r SET used_at = now()
   WHERE r.token_hash = voxbazaar.token_hash(coalesce(p_token, '')) AND r.used_at IS NULL AND r.revoked_at IS NULL AND r.expires_at > now();
  IF NOT FOUND THEN RAISE EXCEPTION 'VBX_INVALID_TOKEN: reset link is invalid or expired' USING ERRCODE = '42501'; END IF;
  UPDATE voxbazaar.password_resets r SET revoked_at = now() WHERE r.user_id = uid AND r.used_at IS NULL AND r.revoked_at IS NULL;
  UPDATE voxbazaar.users SET password_hash = p_password_hash WHERE id = uid RETURNING email INTO e;
  PERFORM voxbazaar.revoke_all_login_sessions(uid, 'password_reset');
  UPDATE voxbazaar.refresh_tokens SET revoked_at = now() WHERE user_id = uid AND revoked_at IS NULL;   -- legacy pr_/rt_ rows
  UPDATE voxbazaar.staff_sessions SET revoked_at = now() WHERE staff_sessions.user_id = uid AND revoked_at IS NULL;
  UPDATE voxbazaar.login_throttle lt SET failures = 0, locked_until = NULL, window_started_at = now() WHERE lt.email = e;
  INSERT INTO voxbazaar.audit_log (actor, action) VALUES (e, 'Password reset by email link');
  RETURN uid;
END
$fn$;

-- 8. Mail worker (vb_mailer only). Claims are leased for 5 minutes (a crashed worker's mail is re-offered); 5 attempts
-- at most; links older than 1 hour are never sent; every final state clears the token from the payload.
-- Each claim returns a fresh claim token (a claim generation). complete_outbox and fail_outbox act only if, atomically,
-- (1) the token is the CURRENT generation's and (2) its 5-minute lease has not expired (revision 9, owner decision
-- 2026-11-14: hard expiry). A worker whose lease expired can therefore never mark the mail, whether or not another
-- worker has taken it over (review finding F11; PR #67 MAILER_STALE_ACK_ACCEPTED; revision 8 test "mailer hard-expiry").
-- Delivery is at least once: a send that finished after its lease expired is offered again. Recovery policy and the
-- duplicate-delivery cases: MAILER_CONTRACT.md section 3a.
CREATE FUNCTION voxbazaar.claim_outbox(p_limit integer)
  RETURNS TABLE (id bigint, to_email text, template text, payload jsonb, claim_token text) LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE ct text := voxbazaar.new_token();
BEGIN
  UPDATE voxbazaar.mail_outbox m SET payload = '{}'::jsonb, dead_at = now(), claim_hash = NULL,
         last_error = coalesce(m.last_error, 'link expired before sending')
   WHERE m.sent_at IS NULL AND m.dead_at IS NULL AND m.template = 'password_reset' AND m.created_at < now() - interval '1 hour';
  -- Revision 9: the last (5th) attempt whose lease expired without a valid acknowledgement is dead, not stuck: with hard
  -- expiry its late ack or failure report is refused, and attempts < 5 keeps it from being offered again.
  WITH d AS (
    UPDATE voxbazaar.mail_outbox m SET payload = '{}'::jsonb, dead_at = now(), claim_hash = NULL,
           last_error = coalesce(m.last_error, 'lease expired on the last attempt')
     WHERE m.sent_at IS NULL AND m.dead_at IS NULL AND m.attempts >= 5 AND m.claimed_at < now() - interval '5 minutes'
    RETURNING m.template, m.to_email)
  INSERT INTO voxbazaar.audit_log (actor, action)
  SELECT 'system', 'Mail gave up after 5 attempts (' || d.template || ') to ' || d.to_email FROM d;
  RETURN QUERY
  UPDATE voxbazaar.mail_outbox m SET claimed_at = now(), attempts = m.attempts + 1, claim_hash = voxbazaar.token_hash(ct || ':' || m.id)
   -- Revision 10 correction (PG17.11 scope 1, L23): the ids are collected ONCE (ARRAY(...) is an InitPlan), so the
   -- LIMIT holds whatever join plan the planner picks. With "id IN (SELECT ... LIMIT ... SKIP LOCKED)" a plan that
   -- re-runs the subquery can claim more mails than asked (PG17.11: 6 for a limit of 2).
   WHERE m.id = ANY (ARRAY(SELECT o.id FROM voxbazaar.mail_outbox o WHERE o.sent_at IS NULL AND o.dead_at IS NULL AND o.attempts < 5
                    AND (o.claimed_at IS NULL OR o.claimed_at < now() - interval '5 minutes')
                  ORDER BY o.id LIMIT least(greatest(coalesce(p_limit, 10), 1), 50) FOR UPDATE SKIP LOCKED))
  RETURNING m.id, m.to_email, m.template, m.payload, ct || ':' || m.id;
END
$fn$;

CREATE FUNCTION voxbazaar.complete_outbox(p_id bigint, p_claim_token text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
BEGIN
  UPDATE voxbazaar.mail_outbox o SET sent_at = now(), payload = '{}'::jsonb, claim_hash = NULL
   WHERE o.id = p_id AND o.sent_at IS NULL AND o.dead_at IS NULL AND o.claim_hash = voxbazaar.token_hash(coalesce(p_claim_token, ''))
     AND o.claimed_at > clock_timestamp() - interval '5 minutes';      -- hard expiry (revision 9)
  RETURN FOUND;
END
$fn$;

-- A failed send inside the lease: release it now; after the 5th attempt the mail is dead (token cleared, audit row).
CREATE FUNCTION voxbazaar.fail_outbox(p_id bigint, p_claim_token text, p_error text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE m voxbazaar.mail_outbox;
BEGIN
  UPDATE voxbazaar.mail_outbox o SET claimed_at = NULL, claim_hash = NULL, last_error = left(coalesce(p_error, 'unknown'), 500)
   WHERE o.id = p_id AND o.sent_at IS NULL AND o.dead_at IS NULL AND o.claim_hash = voxbazaar.token_hash(coalesce(p_claim_token, ''))
     AND o.claimed_at > clock_timestamp() - interval '5 minutes'       -- hard expiry (revision 9)
  RETURNING * INTO m;
  IF m.id IS NOT NULL AND m.attempts >= 5 THEN
    UPDATE voxbazaar.mail_outbox SET dead_at = now(), payload = '{}'::jsonb WHERE id = m.id;
    INSERT INTO voxbazaar.audit_log (actor, action) VALUES ('system', 'Mail gave up after 5 attempts (' || m.template || ') to ' || m.to_email);
  END IF;
END
$fn$;

-- 9. Session revocation amendment: disabling an account or changing its password (through the functions, or today's
-- direct UPDATE before 0010) revokes every login session and staff session in the same transaction. Re-enabling never
-- revives them (K24). Same rule as the backend amendment's account_sessions_revoked.
CREATE FUNCTION voxbazaar.users_disable_revokes_sessions() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
BEGIN
  IF NEW.status = 'disabled' AND OLD.status IS DISTINCT FROM 'disabled' THEN
    PERFORM voxbazaar.revoke_all_login_sessions(NEW.id, 'disabled');
  ELSIF NEW.password_hash IS DISTINCT FROM OLD.password_hash THEN
    PERFORM voxbazaar.revoke_all_login_sessions(NEW.id, 'password_reset');
  END IF;
  RETURN NULL;
END
$fn$;
CREATE TRIGGER users_disable_revokes_sessions AFTER UPDATE OF status, password_hash ON voxbazaar.users
  FOR EACH ROW EXECUTE FUNCTION voxbazaar.users_disable_revokes_sessions();

-- 9b. Staff sign-in bound to a login session (review finding F6). Same rules as the 0008 two-argument form (which loses
-- vb_app's EXECUTE below, and whose sessions the staff_sessions_bound check now refuses), plus: the login session must be
-- live and belong to the same user. Ending that login session (logout, sign out everywhere, reset, disable, theft
-- detection, cap) ends the staff session in the same transaction.
CREATE FUNCTION voxbazaar.open_staff_session(p_login_session_id text, p_user_id text, p_code text)
  RETURNS TABLE (session_token text, expires_at timestamptz) LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE u voxbazaar.users; m voxbazaar.staff_mfa; st bigint; t text;
BEGIN
  SELECT * INTO u FROM voxbazaar.users x WHERE x.id = p_user_id FOR KEY SHARE;
  IF NOT EXISTS (SELECT 1 FROM voxbazaar.login_sessions ls WHERE ls.id = p_login_session_id AND ls.user_id = p_user_id
                   AND ls.revoked_at IS NULL) THEN
    RETURN;
  END IF;
  SELECT * INTO m FROM voxbazaar.staff_mfa x WHERE x.user_id = p_user_id FOR NO KEY UPDATE;
  IF u.id IS NULL OR u.status <> 'active' OR u.role <> 'admin' OR m.user_id IS NULL OR m.confirmed_at IS NULL
     OR (m.locked_until IS NOT NULL AND m.locked_until > now()) THEN
    RETURN;
  END IF;
  IF m.locked_until IS NOT NULL THEN m.failed_attempts := 0; m.locked_until := NULL; END IF;   -- expired lock (F7)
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
  UPDATE voxbazaar.staff_mfa x SET last_step = st, failed_attempts = 0, locked_until = NULL, updated_at = now() WHERE x.user_id = p_user_id;
  t := voxbazaar.new_token();
  INSERT INTO voxbazaar.staff_sessions (user_id, token_hash, expires_at, login_session_id)
  VALUES (p_user_id, voxbazaar.token_hash(t), now() + interval '8 hours', p_login_session_id);
  INSERT INTO voxbazaar.audit_log (actor, action) VALUES (u.email, 'Staff session opened');
  RETURN QUERY SELECT t, now() + interval '8 hours';
END
$fn$;
REVOKE EXECUTE ON FUNCTION voxbazaar.open_staff_session(text, text) FROM vb_app;

-- 10. Grants. The reset functions (request_password_reset, complete_password_reset) get NO grant here: while no mail
-- worker delivers reset links, vb_app must not be able to queue them (owner item 4). 0011 grants them at cutover.
GRANT EXECUTE ON FUNCTION voxbazaar.login_allowed(text), voxbazaar.record_login_failure(text), voxbazaar.issue_verified_login(text, text),
  voxbazaar.open_staff_session(text, text, text), voxbazaar.auth_session_active(text, text), voxbazaar.staff_token_bound(text, text, text),
  voxbazaar.session_for_refresh(text),
  voxbazaar.rotate_login_session(text), voxbazaar.logout_session(text), voxbazaar.logout_all_sessions(text) TO vb_app;
GRANT USAGE ON SCHEMA voxbazaar TO vb_mailer;
GRANT EXECUTE ON FUNCTION voxbazaar.claim_outbox(integer), voxbazaar.complete_outbox(bigint, text), voxbazaar.fail_outbox(bigint, text, text) TO vb_mailer;
