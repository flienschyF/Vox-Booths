-- MIGRATION 0014 (draft, PR #93 review; owner decision 2026-11-24): no full email address in audit_log.
-- Marketplace Admin shows audit_log, and several writers put addresses in it: the 0009/0013 functions (sign-in lock,
-- staff sign-in and session, refresh-token reuse, password reset, staff second-factor locks, mail "gave up") and the API
-- (for example a seller's email as the actor of a refund). This migration masks them at one place, for every writer.
-- Applied by the repository runner (apps/api/db/migrate.ts / migrate-pg17.ts) in manifest order, after 0013.
-- Reverse: docs/database/rollback/0014_audit_log_email_privacy.down.sql.draft.txt (operator script). The reverse keeps
-- the masked rows masked; the original addresses are not kept anywhere.
-- Numbering: 0014 (owner decision 2026-11-25). The Option B drafts (0012a/0012b) wait until after 30 November and take
-- the next free numbers then.

-- 1. Masking. 'jane.doe@example.com' -> 'j***@e***'. Owner only: no grant.
--    mask_email: one value; no '@' (or nothing before it) -> '***'.
--    mask_emails: every address inside a text (local part + '@' + domain with a dot); other text is unchanged, and an
--    already masked value ('j***@e***', no dot after '@') is left as it is.
CREATE FUNCTION voxbazaar.mask_email(p_email text) RETURNS text LANGUAGE sql SECURITY INVOKER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
  SELECT CASE WHEN strpos(coalesce(p_email, ''), '@') > 1
              THEN left(p_email, 1) || '***@' || left(split_part(p_email, '@', 2), 1) || '***'
              ELSE '***' END
$fn$;
REVOKE ALL ON FUNCTION voxbazaar.mask_email(text) FROM PUBLIC;

CREATE FUNCTION voxbazaar.mask_emails(p_text text) RETURNS text LANGUAGE plpgsql SECURITY INVOKER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE m text; r text := p_text;
BEGIN
  -- (The repository SQL policy refuses backslashes, so the dot is written [.] and each match is replaced by text.)
  FOR m IN SELECT d.e FROM (SELECT DISTINCT x[1] AS e FROM regexp_matches(coalesce(p_text, ''),
             '([A-Za-z0-9._%+-]+@[A-Za-z0-9][A-Za-z0-9-]*(?:[.][A-Za-z0-9-]+)+)', 'g') AS x) d ORDER BY length(d.e) DESC LOOP
    r := replace(r, m, voxbazaar.mask_email(m));
  END LOOP;
  RETURN r;
END
$fn$;
REVOKE ALL ON FUNCTION voxbazaar.mask_emails(text) FROM PUBLIC;

-- 2. Every audit row, whoever writes it. An actor that is exactly a user's address keeps who it was through the user id:
-- 'jane.doe@example.com' -> 'j***@e*** (usr_123)'. Support resolves the id with owner access; vb_app sees no address.
-- SECURITY DEFINER (owner) so the lookup doesn't depend on the writer's privileges on users.
CREATE FUNCTION voxbazaar.audit_log_mask_emails() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE uid text;
BEGIN
  IF strpos(coalesce(NEW.actor, ''), '@') > 0 THEN
    SELECT u.id INTO uid FROM voxbazaar.users u WHERE u.email = lower(btrim(NEW.actor));
    NEW.actor := voxbazaar.mask_emails(NEW.actor) || CASE WHEN uid IS NOT NULL THEN ' (' || uid || ')' ELSE '' END;
  END IF;
  NEW.action := voxbazaar.mask_emails(NEW.action);
  RETURN NEW;
END
$fn$;
REVOKE ALL ON FUNCTION voxbazaar.audit_log_mask_emails() FROM PUBLIC;
CREATE TRIGGER audit_log_mask_emails BEFORE INSERT OR UPDATE OF actor, action ON voxbazaar.audit_log
  FOR EACH ROW EXECUTE FUNCTION voxbazaar.audit_log_mask_emails();

-- 3. Rows written before 0014 (owner decision: all addresses). The UPDATE only re-fires the trigger above.
UPDATE voxbazaar.audit_log SET actor = actor, action = action WHERE strpos(actor, '@') > 0 OR strpos(action, '@') > 0;

-- 4. claim_outbox and fail_outbox: unchanged from 0009 (revision 10 InitPlan claim, revision 9 hard expiry), except the
-- "gave up" audit row, which now names the outbox row and a masked address instead of the full address:
--   0009: 'Mail gave up after 5 attempts (password_reset) to jane.doe@example.com'
--   0014: 'Mail gave up after 5 attempts (password_reset): outbox 42 to j***@e***'
-- (The trigger would mask the address anyway; naming the outbox row lets support find the mail with owner access.)
-- Same signatures, so existing grants (EXECUTE to vb_mailer only) are kept.
CREATE OR REPLACE FUNCTION voxbazaar.claim_outbox(p_limit integer)
  RETURNS TABLE (id bigint, to_email text, template text, payload jsonb, claim_token text) LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE ct text := voxbazaar.new_token();
BEGIN
  UPDATE voxbazaar.mail_outbox m SET payload = '{}'::jsonb, dead_at = now(), claim_hash = NULL,
         last_error = coalesce(m.last_error, 'link expired before sending')
   WHERE m.sent_at IS NULL AND m.dead_at IS NULL AND m.template = 'password_reset' AND m.created_at < now() - interval '1 hour';
  WITH d AS (
    UPDATE voxbazaar.mail_outbox m SET payload = '{}'::jsonb, dead_at = now(), claim_hash = NULL,
           last_error = coalesce(m.last_error, 'lease expired on the last attempt')
     WHERE m.sent_at IS NULL AND m.dead_at IS NULL AND m.attempts >= 5 AND m.claimed_at < now() - interval '5 minutes'
    RETURNING m.id, m.template, m.to_email)
  INSERT INTO voxbazaar.audit_log (actor, action)
  SELECT 'system', 'Mail gave up after 5 attempts (' || d.template || '): outbox ' || d.id || ' to ' || voxbazaar.mask_email(d.to_email) FROM d;
  RETURN QUERY
  UPDATE voxbazaar.mail_outbox m SET claimed_at = now(), attempts = m.attempts + 1, claim_hash = voxbazaar.token_hash(ct || ':' || m.id)
   WHERE m.id = ANY (ARRAY(SELECT o.id FROM voxbazaar.mail_outbox o WHERE o.sent_at IS NULL AND o.dead_at IS NULL AND o.attempts < 5
                    AND (o.claimed_at IS NULL OR o.claimed_at < now() - interval '5 minutes')
                  ORDER BY o.id LIMIT least(greatest(coalesce(p_limit, 10), 1), 50) FOR UPDATE SKIP LOCKED))
  RETURNING m.id, m.to_email, m.template, m.payload, ct || ':' || m.id;
END
$fn$;

CREATE OR REPLACE FUNCTION voxbazaar.fail_outbox(p_id bigint, p_claim_token text, p_error text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE m voxbazaar.mail_outbox;
BEGIN
  UPDATE voxbazaar.mail_outbox o SET claimed_at = NULL, claim_hash = NULL, last_error = left(coalesce(p_error, 'unknown'), 500)
   WHERE o.id = p_id AND o.sent_at IS NULL AND o.dead_at IS NULL AND o.claim_hash = voxbazaar.token_hash(coalesce(p_claim_token, ''))
     AND o.claimed_at > clock_timestamp() - interval '5 minutes'
  RETURNING * INTO m;
  IF m.id IS NOT NULL AND m.attempts >= 5 THEN
    UPDATE voxbazaar.mail_outbox SET dead_at = now(), payload = '{}'::jsonb WHERE id = m.id;
    INSERT INTO voxbazaar.audit_log (actor, action)
    VALUES ('system', 'Mail gave up after 5 attempts (' || m.template || '): outbox ' || m.id || ' to ' || voxbazaar.mask_email(m.to_email));
  END IF;
END
$fn$;

-- 5. Outbox health for monitoring (counts and one age only; never an address, payload or token). For vb_mailer, so the
-- worker can log backlog on staging. Pending = not sent and not dead; in_lease = pending with a live 5-minute claim;
-- retrying = pending whose last attempt failed (last_error set); dead_24h / sent_24h = final states in the last 24 hours.
CREATE FUNCTION voxbazaar.outbox_health()
  RETURNS TABLE (pending integer, in_lease integer, retrying integer, oldest_pending_seconds integer, dead_24h integer, sent_24h integer)
  LANGUAGE sql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
  SELECT (count(*) FILTER (WHERE o.sent_at IS NULL AND o.dead_at IS NULL))::integer,
         (count(*) FILTER (WHERE o.sent_at IS NULL AND o.dead_at IS NULL AND o.claimed_at > now() - interval '5 minutes'))::integer,
         (count(*) FILTER (WHERE o.sent_at IS NULL AND o.dead_at IS NULL AND o.last_error IS NOT NULL))::integer,
         coalesce(floor(extract(epoch FROM now() - min(o.created_at) FILTER (WHERE o.sent_at IS NULL AND o.dead_at IS NULL))), 0)::integer,
         (count(*) FILTER (WHERE o.dead_at > now() - interval '24 hours'))::integer,
         (count(*) FILTER (WHERE o.sent_at > now() - interval '24 hours'))::integer
    FROM voxbazaar.mail_outbox o
$fn$;
REVOKE ALL ON FUNCTION voxbazaar.outbox_health() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION voxbazaar.outbox_health() TO vb_mailer;
