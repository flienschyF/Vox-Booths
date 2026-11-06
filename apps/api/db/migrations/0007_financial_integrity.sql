-- 0007: money and refund integrity enforced by the database. Adapted from R2 (issue #3, Option A).
-- The backend still calculates every amount; these checks reject inconsistent writes instead of storing them.

ALTER TABLE voxbazaar.orders
  ADD CONSTRAINT orders_amounts_nonnegative CHECK (items_cents >= 0 AND shipping_cents >= 0 AND tax_cents >= 0),
  ADD CONSTRAINT orders_total_matches CHECK (total_cents::bigint = items_cents::bigint + shipping_cents + tax_cents),
  ADD CONSTRAINT orders_payment_shape CHECK ((
    jsonb_typeof(payment) = 'object'
    AND jsonb_typeof(payment->'provider') = 'string'
    AND jsonb_typeof(payment->'status') = 'string'
    AND payment->>'provider' IN ('none', 'stripe')
    AND payment->>'status' IN ('requires_payment', 'paid', 'failed')
    AND (payment->>'provider' <> 'none' OR payment->>'status' = 'paid')) IS TRUE);

ALTER TABLE voxbazaar.vendor_orders
  ADD CONSTRAINT vendor_orders_amounts_nonnegative CHECK (
    subtotal_cents >= 0 AND shipping_cents >= 0 AND tax_cents >= 0
    AND platform_fee_cents >= 0 AND platform_fee_cents <= subtotal_cents),
  -- Sales tax is collected by the marketplace (facilitator), so it is never part of the seller payout.
  ADD CONSTRAINT vendor_orders_payout_matches CHECK (payout_cents::bigint = subtotal_cents::bigint + shipping_cents - platform_fee_cents);

ALTER TABLE voxbazaar.refunds
  ADD CONSTRAINT refunds_amount_positive CHECK (amount_cents > 0),
  ADD CONSTRAINT refunds_actor_present CHECK (length(btrim(actor)) > 0);

-- ALTER TABLE above holds write-excluding locks until this migration commits. Validate historical aggregates
-- in that same transaction; installing a trigger alone does not check rows written before the trigger existed.
CREATE FUNCTION voxbazaar.validate_existing_financials()
  RETURNS void LANGUAGE plpgsql
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
BEGIN
  IF EXISTS (
    SELECT 1 FROM voxbazaar.orders o
    LEFT JOIN LATERAL (
      SELECT count(*) AS n, coalesce(sum(v.subtotal_cents), 0) AS items,
        coalesce(sum(v.shipping_cents), 0) AS shipping, coalesce(sum(v.tax_cents), 0) AS tax
      FROM voxbazaar.vendor_orders v WHERE v.order_id = o.id
    ) totals ON true
    WHERE totals.n = 0 OR o.items_cents::bigint <> totals.items
      OR o.shipping_cents::bigint <> totals.shipping OR o.tax_cents::bigint <> totals.tax
  ) THEN
    RAISE EXCEPTION 'VBX_EXISTING_ORDER_TOTAL_MISMATCH: historical order aggregates are inconsistent' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (
    SELECT 1 FROM voxbazaar.vendor_orders v
    JOIN voxbazaar.refunds r ON r.vendor_order_id = v.id
    GROUP BY v.id, v.order_id, v.subtotal_cents, v.shipping_cents, v.tax_cents
    HAVING sum(r.amount_cents) > v.subtotal_cents::bigint + v.shipping_cents + v.tax_cents
      OR bool_or(r.order_id IS DISTINCT FROM v.order_id)
  ) THEN
    RAISE EXCEPTION 'VBX_EXISTING_REFUND_EXCEEDS_TOTAL: historical refund aggregates are inconsistent' USING ERRCODE = '23514';
  END IF;
END
$fn$;
SELECT voxbazaar.validate_existing_financials();
REVOKE ALL ON FUNCTION voxbazaar.validate_existing_financials() FROM PUBLIC;

-- Refund cap: refunds for one vendor order can never exceed what the buyer paid for it. The vendor order row is
-- locked first, so concurrent refunds serialize even if a future code path forgets its own lock.
CREATE FUNCTION voxbazaar.refunds_check_cap()
  RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE
  parent_order text;
  paid_cents bigint;
  refunded_cents bigint;
BEGIN
  SELECT v.order_id, v.subtotal_cents::bigint + v.shipping_cents + v.tax_cents INTO parent_order, paid_cents
  FROM voxbazaar.vendor_orders v WHERE v.id = NEW.vendor_order_id FOR UPDATE;
  IF NOT FOUND OR parent_order IS DISTINCT FROM NEW.order_id THEN
    RAISE EXCEPTION 'VBX_REFUND_ORDER_MISMATCH: refund % does not match vendor order %', NEW.id, NEW.vendor_order_id
      USING ERRCODE = '23514';
  END IF;
  SELECT coalesce(sum(r.amount_cents), 0) INTO refunded_cents FROM voxbazaar.refunds r WHERE r.vendor_order_id = NEW.vendor_order_id;
  IF refunded_cents + NEW.amount_cents > paid_cents THEN
    RAISE EXCEPTION 'VBX_REFUND_EXCEEDS_TOTAL: refunds for vendor order % would exceed % cents', NEW.vendor_order_id, paid_cents
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$fn$;

CREATE TRIGGER refunds_check_cap
  BEFORE INSERT ON voxbazaar.refunds
  FOR EACH ROW EXECUTE FUNCTION voxbazaar.refunds_check_cap();

-- Order totals equal the sum of their vendor orders. Checked at commit, after checkout has inserted every vendor order.
CREATE FUNCTION voxbazaar.orders_check_totals()
  RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE
  parent_id text; vendor_count bigint;
  order_items_cents bigint; order_shipping_cents bigint; order_tax_cents bigint;
  vendor_items_cents bigint; vendor_shipping_cents bigint; vendor_tax_cents bigint;
BEGIN
  IF TG_TABLE_NAME = 'orders' THEN
    parent_id := NEW.id;
  ELSE
    parent_id := NEW.order_id;
  END IF;
  SELECT o.items_cents, o.shipping_cents, o.tax_cents INTO order_items_cents, order_shipping_cents, order_tax_cents
  FROM voxbazaar.orders o WHERE o.id = parent_id;
  SELECT count(*), coalesce(sum(v.subtotal_cents), 0), coalesce(sum(v.shipping_cents), 0), coalesce(sum(v.tax_cents), 0)
    INTO vendor_count, vendor_items_cents, vendor_shipping_cents, vendor_tax_cents
  FROM voxbazaar.vendor_orders v WHERE v.order_id = parent_id;
  IF vendor_count = 0 OR order_items_cents IS DISTINCT FROM vendor_items_cents
     OR order_shipping_cents IS DISTINCT FROM vendor_shipping_cents
     OR order_tax_cents IS DISTINCT FROM vendor_tax_cents THEN
    RAISE EXCEPTION 'VBX_ORDER_TOTAL_MISMATCH: order % amounts differ from its vendor orders', parent_id
      USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END
$fn$;

CREATE CONSTRAINT TRIGGER orders_check_vendor_totals
  AFTER INSERT ON voxbazaar.orders
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION voxbazaar.orders_check_totals();

CREATE CONSTRAINT TRIGGER vendor_orders_check_order_totals
  AFTER INSERT ON voxbazaar.vendor_orders
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION voxbazaar.orders_check_totals();

REVOKE ALL ON FUNCTION voxbazaar.refunds_check_cap() FROM PUBLIC;
REVOKE ALL ON FUNCTION voxbazaar.orders_check_totals() FROM PUBLIC;
