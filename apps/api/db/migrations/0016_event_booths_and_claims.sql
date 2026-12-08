-- 0016 Bazaar Day, part 2: booths and the claim / withdraw functions. Applies after 0015 (same actor rules).
-- An approved seller claims a booth for their own shop on a published Bazaar Day, until claim_closes_at and until the
-- capacity is full. Withdrawing marks the booth withdrawn; claiming again reuses the same row (UNIQUE (event_id, shop_id)).
-- The quota is never exceeded: claim_bazaar_booth locks the event row with SELECT ... FOR UPDATE and only then counts the
-- booths whose status is claimed, so two concurrent claims for the last place are decided one at a time.
-- vb_app has no write privilege on event_booths: the only way to claim or withdraw is through the two functions below.

CREATE TABLE voxbazaar.event_booths (
  event_id   text NOT NULL REFERENCES voxbazaar.bazaar_events(id) ON DELETE RESTRICT,
  shop_id    text NOT NULL REFERENCES voxbazaar.shops(id) ON DELETE RESTRICT,
  status     text NOT NULL DEFAULT 'claimed' CHECK (status IN ('claimed', 'withdrawn')),
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, shop_id)   -- the UNIQUE (event_id, shop_id) rule: one row per shop per Bazaar Day, reused on re-claim
);
CREATE INDEX event_booths_event_idx ON voxbazaar.event_booths (event_id, status);
CREATE INDEX event_booths_shop_idx ON voxbazaar.event_booths (shop_id);

CREATE TABLE voxbazaar.event_booth_status_history (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id    text NOT NULL,
  shop_id     text NOT NULL,
  from_status text,
  to_status   text NOT NULL,
  actor       text NOT NULL CHECK (length(actor) BETWEEN 1 AND 200),
  actor_type  text NOT NULL CHECK (actor_type IN ('buyer', 'seller', 'staff', 'system', 'stripe', 'migration', 'unattributed')),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (event_id, shop_id) REFERENCES voxbazaar.event_booths (event_id, shop_id) ON DELETE RESTRICT,
  CHECK (from_status IS DISTINCT FROM to_status)
);
CREATE INDEX event_booth_status_history_idx ON voxbazaar.event_booth_status_history (event_id, shop_id, id);

-- A booth row never changes event or shop, and moves only claimed <-> withdrawn.
CREATE FUNCTION voxbazaar.event_booths_guard()
  RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'claimed' THEN
      RAISE EXCEPTION 'VBX_INVALID_BOOTH: a booth is created as claimed' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.event_id IS DISTINCT FROM OLD.event_id OR NEW.shop_id IS DISTINCT FROM OLD.shop_id THEN
    RAISE EXCEPTION 'VBX_INVALID_BOOTH: a booth never moves to another event or shop' USING ERRCODE = '23514';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT ((OLD.status, NEW.status) IN (('claimed', 'withdrawn'), ('withdrawn', 'claimed'))) THEN
    RAISE EXCEPTION 'VBX_INVALID_TRANSITION: booth cannot move from % to %', OLD.status, NEW.status USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$fn$;

CREATE TRIGGER event_booths_guard
  BEFORE INSERT OR UPDATE ON voxbazaar.event_booths
  FOR EACH ROW EXECUTE FUNCTION voxbazaar.event_booths_guard();

CREATE FUNCTION voxbazaar.event_booths_record_status()
  RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NULL;
  END IF;
  INSERT INTO voxbazaar.event_booth_status_history (event_id, shop_id, from_status, to_status, actor, actor_type)
  VALUES (NEW.event_id, NEW.shop_id, CASE WHEN TG_OP = 'UPDATE' THEN OLD.status END, NEW.status,
    left(btrim(current_setting('vbx.actor', true)), 200), btrim(current_setting('vbx.actor_type', true)));
  RETURN NULL;
END
$fn$;

CREATE TRIGGER event_booths_record_status
  AFTER INSERT OR UPDATE OF status ON voxbazaar.event_booths
  FOR EACH ROW EXECUTE FUNCTION voxbazaar.event_booths_record_status();

-- Capacity of a Bazaar Day can be raised freely, but never below the booths already claimed. The UPDATE holds the event
-- row lock when this runs, so a concurrent claim (which locks the same row first) cannot interleave. Named so that it fires
-- after bazaar_events_guard (0015).
CREATE FUNCTION voxbazaar.bazaar_events_guard_capacity()
  RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE
  claimed_now integer;
BEGIN
  IF NEW.capacity < OLD.capacity THEN
    SELECT count(*) INTO claimed_now FROM voxbazaar.event_booths b WHERE b.event_id = NEW.id AND b.status = 'claimed';
    IF NEW.capacity < claimed_now THEN
      RAISE EXCEPTION 'VBX_CAPACITY_BELOW_CLAIMED: Bazaar Day % has % claimed booths', NEW.id, claimed_now USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END
$fn$;

CREATE TRIGGER bazaar_events_guard_capacity
  BEFORE UPDATE OF capacity ON voxbazaar.bazaar_events
  FOR EACH ROW EXECUTE FUNCTION voxbazaar.bazaar_events_guard_capacity();

-- Claim your booth. The caller (the API) sets vbx.actor = the seller's user id and vbx.actor_type = 'seller' for the
-- transaction. The shop must belong to that user and be approved; the Bazaar Day must be published and before
-- claim_closes_at. Returns 'claimed'.
CREATE FUNCTION voxbazaar.claim_bazaar_booth(p_event_id text, p_shop_id text)
  RETURNS text LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE
  who  text := voxbazaar.bazaar_actor_id();
  kind text := nullif(btrim(current_setting('vbx.actor_type', true)), '');
  shop_user   text;
  shop_state  text;
  ev          record;
  booth_state text;
  claimed_now integer;
BEGIN
  IF who IS NULL OR kind IS DISTINCT FROM 'seller' THEN
    RAISE EXCEPTION 'VBX_ACTOR_REQUIRED: claiming a booth needs vbx.actor and vbx.actor_type = seller' USING ERRCODE = '23514';
  END IF;
  IF NOT voxbazaar.bazaar_actor_valid('seller', who) THEN
    RAISE EXCEPTION 'VBX_ACTOR_NOT_AUTHORIZED: % is not an active member', who USING ERRCODE = '42501';
  END IF;
  SELECT s.owner_id, s.status INTO shop_user, shop_state FROM voxbazaar.shops s WHERE s.id = p_shop_id;
  IF shop_user IS DISTINCT FROM who THEN
    RAISE EXCEPTION 'VBX_NOT_YOURS: shop % is not the acting seller''s', p_shop_id USING ERRCODE = '42501';
  END IF;
  IF shop_state <> 'approved' THEN
    RAISE EXCEPTION 'VBX_SHOP_NOT_APPROVED: shop % is %', p_shop_id, shop_state USING ERRCODE = '23514';
  END IF;
  -- The lock that serializes every claim, withdrawal and capacity change of this Bazaar Day.
  SELECT e.status, e.capacity, e.claim_closes_at INTO ev FROM voxbazaar.bazaar_events e WHERE e.id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'VBX_EVENT_NOT_FOUND: Bazaar Day % does not exist', p_event_id USING ERRCODE = 'P0002';
  END IF;
  IF ev.status <> 'published' THEN
    RAISE EXCEPTION 'VBX_EVENT_NOT_PUBLISHED: Bazaar Day % is %', p_event_id, ev.status USING ERRCODE = '23514';
  END IF;
  IF now() >= ev.claim_closes_at THEN
    RAISE EXCEPTION 'VBX_CLAIM_CLOSED: claims for Bazaar Day % closed at %', p_event_id, ev.claim_closes_at USING ERRCODE = '23514';
  END IF;
  SELECT b.status INTO booth_state FROM voxbazaar.event_booths b WHERE b.event_id = p_event_id AND b.shop_id = p_shop_id FOR UPDATE;
  IF booth_state = 'claimed' THEN
    RAISE EXCEPTION 'VBX_ALREADY_CLAIMED: shop % already has a booth on Bazaar Day %', p_shop_id, p_event_id USING ERRCODE = '23505';
  END IF;
  SELECT count(*) INTO claimed_now FROM voxbazaar.event_booths b WHERE b.event_id = p_event_id AND b.status = 'claimed';
  IF claimed_now >= ev.capacity THEN
    RAISE EXCEPTION 'VBX_CAPACITY_REACHED: Bazaar Day % has % of % booths claimed', p_event_id, claimed_now, ev.capacity USING ERRCODE = '23514';
  END IF;
  IF booth_state = 'withdrawn' THEN
    UPDATE voxbazaar.event_booths SET status = 'claimed', claimed_at = now() WHERE event_id = p_event_id AND shop_id = p_shop_id;
  ELSE
    INSERT INTO voxbazaar.event_booths (event_id, shop_id, status) VALUES (p_event_id, p_shop_id, 'claimed');
  END IF;
  RETURN 'claimed';
END
$fn$;

-- Withdraw a booth. Same actor and shop rules; the Bazaar Day must be published and not yet started. Returns 'withdrawn'.
CREATE FUNCTION voxbazaar.withdraw_bazaar_booth(p_event_id text, p_shop_id text)
  RETURNS text LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE
  who  text := voxbazaar.bazaar_actor_id();
  kind text := nullif(btrim(current_setting('vbx.actor_type', true)), '');
  shop_user   text;
  shop_state  text;
  ev          record;
  booth_state text;
BEGIN
  IF who IS NULL OR kind IS DISTINCT FROM 'seller' THEN
    RAISE EXCEPTION 'VBX_ACTOR_REQUIRED: withdrawing a booth needs vbx.actor and vbx.actor_type = seller' USING ERRCODE = '23514';
  END IF;
  IF NOT voxbazaar.bazaar_actor_valid('seller', who) THEN
    RAISE EXCEPTION 'VBX_ACTOR_NOT_AUTHORIZED: % is not an active member', who USING ERRCODE = '42501';
  END IF;
  SELECT s.owner_id, s.status INTO shop_user, shop_state FROM voxbazaar.shops s WHERE s.id = p_shop_id;
  IF shop_user IS DISTINCT FROM who THEN
    RAISE EXCEPTION 'VBX_NOT_YOURS: shop % is not the acting seller''s', p_shop_id USING ERRCODE = '42501';
  END IF;
  IF shop_state <> 'approved' THEN
    RAISE EXCEPTION 'VBX_SHOP_NOT_APPROVED: shop % is %', p_shop_id, shop_state USING ERRCODE = '23514';
  END IF;
  SELECT e.status, e.starts_at INTO ev FROM voxbazaar.bazaar_events e WHERE e.id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'VBX_EVENT_NOT_FOUND: Bazaar Day % does not exist', p_event_id USING ERRCODE = 'P0002';
  END IF;
  IF ev.status <> 'published' THEN
    RAISE EXCEPTION 'VBX_EVENT_NOT_PUBLISHED: Bazaar Day % is %', p_event_id, ev.status USING ERRCODE = '23514';
  END IF;
  IF now() >= ev.starts_at THEN
    RAISE EXCEPTION 'VBX_EVENT_STARTED: Bazaar Day % started at %', p_event_id, ev.starts_at USING ERRCODE = '23514';
  END IF;
  SELECT b.status INTO booth_state FROM voxbazaar.event_booths b WHERE b.event_id = p_event_id AND b.shop_id = p_shop_id FOR UPDATE;
  IF booth_state IS DISTINCT FROM 'claimed' THEN
    RAISE EXCEPTION 'VBX_NOT_CLAIMED: shop % has no claimed booth on Bazaar Day %', p_shop_id, p_event_id USING ERRCODE = '23514';
  END IF;
  UPDATE voxbazaar.event_booths SET status = 'withdrawn' WHERE event_id = p_event_id AND shop_id = p_shop_id;
  RETURN 'withdrawn';
END
$fn$;

-- Row level security. Claimed booths are listed for everyone; a seller also sees their own withdrawn rows; staff see all.
-- No INSERT or UPDATE policy and no write grant: only the SECURITY DEFINER functions above (owned by vb_owner, not subject
-- to the policies) change booths.
ALTER TABLE voxbazaar.event_booths ENABLE ROW LEVEL SECURITY;
ALTER TABLE voxbazaar.event_booth_status_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY event_booths_select ON voxbazaar.event_booths FOR SELECT TO vb_app
  USING (status = 'claimed' OR voxbazaar.bazaar_staff_actor()
    OR shop_id IN (SELECT s.id FROM voxbazaar.shops s WHERE s.owner_id = voxbazaar.bazaar_actor_id()));
CREATE POLICY event_booth_status_history_select ON voxbazaar.event_booth_status_history FOR SELECT TO vb_app
  USING (voxbazaar.bazaar_staff_actor());

REVOKE ALL ON TABLE voxbazaar.event_booths, voxbazaar.event_booth_status_history FROM PUBLIC, vb_app;
REVOKE ALL ON SEQUENCE voxbazaar.event_booth_status_history_id_seq FROM PUBLIC, vb_app;
GRANT SELECT ON TABLE voxbazaar.event_booths, voxbazaar.event_booth_status_history TO vb_app;
REVOKE EXECUTE ON FUNCTION voxbazaar.event_booths_guard() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION voxbazaar.event_booths_record_status() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION voxbazaar.bazaar_events_guard_capacity() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION voxbazaar.claim_bazaar_booth(text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION voxbazaar.withdraw_bazaar_booth(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION voxbazaar.claim_bazaar_booth(text, text) TO vb_app;
GRANT EXECUTE ON FUNCTION voxbazaar.withdraw_bazaar_booth(text, text) TO vb_app;
