-- 0005: vendor order status integrity and an append-only status history. Adapted from R2 (issue #3, Option A).
-- Runs as vb_owner inside the runner's per-migration transaction. Row-level security stays disabled by design:
-- the API authorizes tenants, and vb_app receives only the grants below.

-- Status values the API writes (packages/shared STATUS flow, refunds and payment cancellation).
ALTER TABLE voxbazaar.vendor_orders
  ADD CONSTRAINT vendor_orders_status_known CHECK (status IN (
    'awaiting_shipment', 'shipped', 'delivered',
    'preparing_pickup', 'ready_for_pickup', 'picked_up',
    'cancelled', 'refunded')),
  ADD CONSTRAINT vendor_orders_status_matches_delivery CHECK (
    (delivery = 'ship' AND status IN ('awaiting_shipment', 'shipped', 'delivered', 'cancelled', 'refunded')) OR
    (delivery = 'pickup' AND status IN ('preparing_pickup', 'ready_for_pickup', 'picked_up', 'cancelled', 'refunded')));

-- Allowed status changes mirror the API exactly:
--   VENDOR_ORDER_FLOW (seller updates), cancellation of an open order (seller cancel, failed or cancelled payment),
--   and a full refund recorded by staff from any non-terminal or fulfilled status.
-- The starting status is not restricted, so reviewed fixtures and future imports can insert fulfilled orders.
CREATE FUNCTION voxbazaar.vendor_orders_check_transition()
  RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND (OLD.status, NEW.status) NOT IN (
      ('awaiting_shipment', 'shipped'), ('awaiting_shipment', 'cancelled'), ('awaiting_shipment', 'refunded'),
      ('shipped', 'delivered'), ('shipped', 'refunded'),
      ('delivered', 'refunded'),
      ('preparing_pickup', 'ready_for_pickup'), ('preparing_pickup', 'cancelled'), ('preparing_pickup', 'refunded'),
      ('ready_for_pickup', 'picked_up'), ('ready_for_pickup', 'refunded'),
      ('picked_up', 'refunded')) THEN
    RAISE EXCEPTION 'VBX_INVALID_TRANSITION: vendor order % cannot move from % to %', OLD.id, OLD.status, NEW.status
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$fn$;

CREATE TRIGGER vendor_orders_check_transition
  BEFORE UPDATE OF status ON voxbazaar.vendor_orders
  FOR EACH ROW EXECUTE FUNCTION voxbazaar.vendor_orders_check_transition();

-- Append-only history. Only the trigger below writes it; vb_app can read it but never insert or change it.
CREATE TABLE voxbazaar.order_status_history (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  vendor_order_id text NOT NULL REFERENCES voxbazaar.vendor_orders(id) ON DELETE RESTRICT,
  order_id        text NOT NULL REFERENCES voxbazaar.orders(id) ON DELETE RESTRICT,
  from_status     text,
  to_status       text NOT NULL,
  actor           text NOT NULL CHECK (length(actor) BETWEEN 1 AND 200),
  actor_type      text NOT NULL CHECK (actor_type IN ('buyer', 'seller', 'staff', 'system', 'stripe', 'migration', 'unattributed')),
  reason          text NOT NULL DEFAULT '' CHECK (length(reason) <= 500),
  carrier         text NOT NULL DEFAULT '',
  tracking        text NOT NULL DEFAULT '',
  recorded_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (from_status IS DISTINCT FROM to_status)
);
CREATE INDEX order_status_history_vendor_idx ON voxbazaar.order_status_history (vendor_order_id, id);
CREATE INDEX order_status_history_order_idx ON voxbazaar.order_status_history (order_id, id);

-- The actor comes from transaction-local settings (set_config('vbx.actor', ..., true), plus vbx.actor_type and
-- vbx.reason). The API does not set them yet, so rows are recorded as 'unattributed' instead of failing. Making the
-- actor mandatory is a later migration once the API sets it (B5/B8).
CREATE FUNCTION voxbazaar.vendor_orders_record_status()
  RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE
  who  text := nullif(btrim(current_setting('vbx.actor', true)), '');
  kind text := nullif(btrim(current_setting('vbx.actor_type', true)), '');
  why  text := coalesce(current_setting('vbx.reason', true), '');
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NULL;
  END IF;
  INSERT INTO voxbazaar.order_status_history
    (vendor_order_id, order_id, from_status, to_status, actor, actor_type, reason, carrier, tracking)
  VALUES (NEW.id, NEW.order_id, CASE WHEN TG_OP = 'UPDATE' THEN OLD.status END, NEW.status,
    coalesce(left(who, 200), 'unattributed'),
    CASE WHEN who IS NULL THEN 'unattributed' ELSE coalesce(kind, 'system') END,
    left(why, 500), NEW.carrier, NEW.tracking);
  RETURN NULL;
END
$fn$;

CREATE TRIGGER vendor_orders_record_status
  AFTER INSERT OR UPDATE OF status ON voxbazaar.vendor_orders
  FOR EACH ROW EXECUTE FUNCTION voxbazaar.vendor_orders_record_status();

-- Existing vendor orders get one baseline row for their current status.
INSERT INTO voxbazaar.order_status_history (vendor_order_id, order_id, from_status, to_status, actor, actor_type, recorded_at)
SELECT id, order_id, NULL, status, 'migration:0005', 'migration', created_at
FROM voxbazaar.vendor_orders
ORDER BY created_at, id;

REVOKE ALL ON TABLE voxbazaar.order_status_history FROM PUBLIC, vb_app;
REVOKE ALL ON SEQUENCE voxbazaar.order_status_history_id_seq FROM PUBLIC, vb_app;
GRANT SELECT ON TABLE voxbazaar.order_status_history TO vb_app;
REVOKE ALL ON FUNCTION voxbazaar.vendor_orders_check_transition() FROM PUBLIC;
REVOKE ALL ON FUNCTION voxbazaar.vendor_orders_record_status() FROM PUBLIC;
