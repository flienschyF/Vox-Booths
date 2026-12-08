-- 0015 Bazaar Day, part 1: the Bazaar Day calendar (bazaar_events) and its status history.
-- Concept: Marketplace Admin (staff) creates about four Bazaar Days a month; approved sellers claim a booth until the
-- capacity is full (0016). No organizers, no approval step, no live video. Additive only.
-- Actors: every write needs vbx.actor and vbx.actor_type, set ONLY by the API from the authenticated session, per
-- transaction (set_config(..., true)), never from request input. The database checks that the actor exists, is active and
-- holds the role for the action. History rows are written only by the triggers below.
-- Row level security is ON for every table; the policies below are the only way vb_app sees or changes rows.

-- The acting identity from the transaction settings.
CREATE FUNCTION voxbazaar.bazaar_actor_id()
  RETURNS text LANGUAGE sql
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
  SELECT nullif(btrim(current_setting('vbx.actor', true)), '')
$fn$;

-- staff: an active Marketplace Admin with a staff_role. seller: an active member (shop ownership is checked by the caller).
CREATE FUNCTION voxbazaar.bazaar_actor_valid(kind text, who text)
  RETURNS boolean LANGUAGE sql
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
  SELECT CASE
    WHEN kind = 'staff' THEN EXISTS (SELECT 1 FROM voxbazaar.users u
      WHERE u.id = who AND u.status = 'active' AND u.role = 'admin' AND u.staff_role IS NOT NULL)
    WHEN kind = 'seller' THEN EXISTS (SELECT 1 FROM voxbazaar.users u WHERE u.id = who AND u.status = 'active')
    ELSE false
  END
$fn$;

-- True only when the transaction's actor is valid staff. Used by the policies and the guards.
CREATE FUNCTION voxbazaar.bazaar_staff_actor()
  RETURNS boolean LANGUAGE sql
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
  SELECT coalesce(nullif(btrim(current_setting('vbx.actor_type', true)), ''), '') = 'staff'
    AND voxbazaar.bazaar_actor_valid('staff', voxbazaar.bazaar_actor_id())
$fn$;

CREATE TABLE voxbazaar.bazaar_events (
  id              text PRIMARY KEY CHECK (left(id, 4) = 'bzd_' AND length(id) BETWEEN 8 AND 64),
  slug            text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) <= 80),
  name            text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 140),
  theme           text NOT NULL DEFAULT '' CHECK (length(theme) <= 200),
  starts_at       timestamptz NOT NULL,
  ends_at         timestamptz NOT NULL,
  time_zone       text NOT NULL CHECK (length(time_zone) BETWEEN 3 AND 64),
  capacity        integer NOT NULL CHECK (capacity > 0 AND capacity <= 10000),
  claim_closes_at timestamptz NOT NULL,
  status          text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'cancelled')),
  created_by      text NOT NULL REFERENCES voxbazaar.users(id) ON DELETE RESTRICT,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  CHECK (claim_closes_at <= starts_at)
);
CREATE INDEX bazaar_events_listing_idx ON voxbazaar.bazaar_events (starts_at, ends_at) WHERE status = 'published';

CREATE TABLE voxbazaar.bazaar_event_status_history (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id    text NOT NULL REFERENCES voxbazaar.bazaar_events(id) ON DELETE RESTRICT,
  from_status text,
  to_status   text NOT NULL,
  actor       text NOT NULL CHECK (length(actor) BETWEEN 1 AND 200),
  actor_type  text NOT NULL CHECK (actor_type IN ('buyer', 'seller', 'staff', 'system', 'stripe', 'migration', 'unattributed')),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  CHECK (from_status IS DISTINCT FROM to_status)
);
CREATE INDEX bazaar_event_status_history_idx ON voxbazaar.bazaar_event_status_history (event_id, id);

-- Only staff create and change Bazaar Days. Transitions: draft -> published, draft -> cancelled, published -> cancelled;
-- a cancelled Bazaar Day cannot change at all. The slug is locked after the first publish and created_by is always the
-- acting staff member (0016 adds the rule that capacity never drops below the claimed booths).
CREATE FUNCTION voxbazaar.bazaar_events_guard()
  RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE
  who  text := voxbazaar.bazaar_actor_id();
  kind text := nullif(btrim(current_setting('vbx.actor_type', true)), '');
BEGIN
  IF who IS NULL OR kind IS NULL THEN
    RAISE EXCEPTION 'VBX_ACTOR_REQUIRED: Bazaar Day writes need vbx.actor and vbx.actor_type' USING ERRCODE = '23514';
  END IF;
  IF kind <> 'staff' OR NOT voxbazaar.bazaar_actor_valid('staff', who) THEN
    RAISE EXCEPTION 'VBX_STAFF_REQUIRED: only active Marketplace Admin staff create or change a Bazaar Day' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'cancelled' THEN
    RAISE EXCEPTION 'VBX_EVENT_NOT_EDITABLE: Bazaar Day % is cancelled', OLD.id USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'INSERT' OR NEW.time_zone IS DISTINCT FROM OLD.time_zone THEN
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names z WHERE z.name = NEW.time_zone) THEN
      RAISE EXCEPTION 'VBX_INVALID_TIME_ZONE: % is not an IANA time zone name', NEW.time_zone USING ERRCODE = '23514';
    END IF;
  END IF;
  NEW.updated_at := now();
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' THEN
      RAISE EXCEPTION 'VBX_INVALID_EVENT: a Bazaar Day is created as draft' USING ERRCODE = '23514';
    END IF;
    NEW.created_by := who;
    RETURN NEW;
  END IF;
  NEW.created_by := OLD.created_by;
  IF NEW.slug IS DISTINCT FROM OLD.slug AND OLD.status <> 'draft' THEN
    RAISE EXCEPTION 'VBX_SLUG_LOCKED: the slug of a published Bazaar Day does not change' USING ERRCODE = '23514';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT ((OLD.status, NEW.status) IN (('draft', 'published'), ('draft', 'cancelled'), ('published', 'cancelled'))) THEN
      RAISE EXCEPTION 'VBX_INVALID_TRANSITION: Bazaar Day % cannot move from % to %', OLD.id, OLD.status, NEW.status USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END
$fn$;

CREATE TRIGGER bazaar_events_guard
  BEFORE INSERT OR UPDATE ON voxbazaar.bazaar_events
  FOR EACH ROW EXECUTE FUNCTION voxbazaar.bazaar_events_guard();

CREATE FUNCTION voxbazaar.bazaar_events_record_status()
  RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NULL;
  END IF;
  INSERT INTO voxbazaar.bazaar_event_status_history (event_id, from_status, to_status, actor, actor_type)
  VALUES (NEW.id, CASE WHEN TG_OP = 'UPDATE' THEN OLD.status END, NEW.status,
    left(btrim(current_setting('vbx.actor', true)), 200), btrim(current_setting('vbx.actor_type', true)));
  RETURN NULL;
END
$fn$;

CREATE TRIGGER bazaar_events_record_status
  AFTER INSERT OR UPDATE OF status ON voxbazaar.bazaar_events
  FOR EACH ROW EXECUTE FUNCTION voxbazaar.bazaar_events_record_status();

-- Row level security. Draft Bazaar Days are visible to staff only; published and cancelled ones are listed for everyone.
-- Only staff insert or update. There is no DELETE policy and no DELETE grant. The table owner (vb_owner) is not subject to
-- the policies (no FORCE), which is what the SECURITY DEFINER functions of 0016 rely on.
ALTER TABLE voxbazaar.bazaar_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE voxbazaar.bazaar_event_status_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY bazaar_events_select ON voxbazaar.bazaar_events FOR SELECT TO vb_app
  USING (status <> 'draft' OR voxbazaar.bazaar_staff_actor());
CREATE POLICY bazaar_events_insert ON voxbazaar.bazaar_events FOR INSERT TO vb_app
  WITH CHECK (voxbazaar.bazaar_staff_actor());
CREATE POLICY bazaar_events_update ON voxbazaar.bazaar_events FOR UPDATE TO vb_app
  USING (voxbazaar.bazaar_staff_actor()) WITH CHECK (voxbazaar.bazaar_staff_actor());
CREATE POLICY bazaar_event_status_history_select ON voxbazaar.bazaar_event_status_history FOR SELECT TO vb_app
  USING (voxbazaar.bazaar_staff_actor());

-- Privileges: vb_app reads, and writes only the listed columns. Ids, created_by, timestamps and history are never
-- writable by it. No DELETE anywhere. Nothing for vb_mailer or the Supabase API roles.
REVOKE ALL ON TABLE voxbazaar.bazaar_events, voxbazaar.bazaar_event_status_history FROM PUBLIC, vb_app;
REVOKE ALL ON SEQUENCE voxbazaar.bazaar_event_status_history_id_seq FROM PUBLIC, vb_app;
GRANT SELECT ON TABLE voxbazaar.bazaar_events, voxbazaar.bazaar_event_status_history TO vb_app;
GRANT INSERT (id, slug, name, theme, starts_at, ends_at, time_zone, capacity, claim_closes_at) ON voxbazaar.bazaar_events TO vb_app;
GRANT UPDATE (slug, name, theme, starts_at, ends_at, time_zone, capacity, claim_closes_at, status) ON voxbazaar.bazaar_events TO vb_app;
REVOKE EXECUTE ON FUNCTION voxbazaar.bazaar_actor_id() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION voxbazaar.bazaar_actor_valid(text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION voxbazaar.bazaar_staff_actor() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION voxbazaar.bazaar_events_guard() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION voxbazaar.bazaar_events_record_status() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION voxbazaar.bazaar_actor_id() TO vb_app;
GRANT EXECUTE ON FUNCTION voxbazaar.bazaar_actor_valid(text, text) TO vb_app;
GRANT EXECUTE ON FUNCTION voxbazaar.bazaar_staff_actor() TO vb_app;
