-- 0006: normalized order line items. Adapted from R2 (issue #3, Option A).
-- The API contract keeps vendor_orders.items (JSON) as the source the API writes and reads. Each new vendor order's
-- items are copied into order_items by a trigger, validated, and checked against the vendor order's subtotal.
-- vb_app cannot update vendor_orders.items (see 0004), so the two stay consistent. vb_app may only read order_items.

CREATE TABLE voxbazaar.order_items (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  vendor_order_id text NOT NULL REFERENCES voxbazaar.vendor_orders(id) ON DELETE RESTRICT,
  order_id        text NOT NULL REFERENCES voxbazaar.orders(id) ON DELETE RESTRICT,
  shop_id         text NOT NULL REFERENCES voxbazaar.shops(id),
  line_no         integer NOT NULL CHECK (line_no >= 1),
  product_id      text NOT NULL REFERENCES voxbazaar.products(id) ON DELETE RESTRICT,
  title           text NOT NULL,
  variant         text,
  personalization text,
  quantity        integer NOT NULL CHECK (quantity > 0),
  unit_cents      integer NOT NULL CHECK (unit_cents >= 0),
  line_cents      integer NOT NULL,
  UNIQUE (vendor_order_id, line_no),
  CHECK (line_cents::bigint = unit_cents::bigint * quantity)
);
CREATE INDEX order_items_order_idx ON voxbazaar.order_items (order_id);
CREATE INDEX order_items_product_idx ON voxbazaar.order_items (product_id);

-- Copies one vendor order's items. Every line needs productId, quantity, unitCents and lineCents as whole numbers,
-- the product must belong to the vendor order's shop, and the lines must add up to subtotal_cents.
CREATE FUNCTION voxbazaar.derive_order_items(vo voxbazaar.vendor_orders)
  RETURNS void LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
DECLARE
  item jsonb;
  line_number integer := 0;
  lines_total bigint := 0;
  product_shop text;
BEGIN
  IF jsonb_typeof(vo.items) IS DISTINCT FROM 'array' OR jsonb_array_length(vo.items) = 0 THEN
    RAISE EXCEPTION 'VBX_INVALID_ITEMS: vendor order % needs a non-empty items array', vo.id USING ERRCODE = '23514';
  END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(vo.items) LOOP
    line_number := line_number + 1;
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
       OR jsonb_typeof(item->'productId') IS DISTINCT FROM 'string'
       OR jsonb_typeof(item->'quantity') IS DISTINCT FROM 'number'
       OR jsonb_typeof(item->'unitCents') IS DISTINCT FROM 'number'
       OR jsonb_typeof(item->'lineCents') IS DISTINCT FROM 'number'
       OR coalesce(item->>'quantity', '') !~ '^[0-9]{1,10}$'
       OR coalesce(item->>'unitCents', '') !~ '^[0-9]{1,10}$'
       OR coalesce(item->>'lineCents', '') !~ '^[0-9]{1,10}$' THEN
      RAISE EXCEPTION 'VBX_INVALID_ITEMS: vendor order % line % is incomplete', vo.id, line_number USING ERRCODE = '23514';
    END IF;
    -- Check before integer casts; bigint arithmetic avoids overflow in the line multiplication.
    IF (item->>'quantity')::bigint NOT BETWEEN 1 AND 2147483647
       OR (item->>'unitCents')::bigint NOT BETWEEN 0 AND 2147483647
       OR (item->>'lineCents')::bigint NOT BETWEEN 0 AND 2147483647 THEN
      RAISE EXCEPTION 'VBX_INVALID_ITEMS: vendor order % line % exceeds integer range', vo.id, line_number USING ERRCODE = '23514';
    END IF;
    SELECT p.shop_id INTO product_shop FROM voxbazaar.products p WHERE p.id = item->>'productId';
    IF product_shop IS DISTINCT FROM vo.shop_id THEN
      RAISE EXCEPTION 'VBX_INVALID_ITEMS: vendor order % line % is not a product of its shop', vo.id, line_number USING ERRCODE = '23514';
    END IF;
    INSERT INTO voxbazaar.order_items
      (vendor_order_id, order_id, shop_id, line_no, product_id, title, variant, personalization, quantity, unit_cents, line_cents)
    VALUES (vo.id, vo.order_id, vo.shop_id, line_number, item->>'productId', coalesce(item->>'title', ''),
      item->>'variant', item->>'personalization', (item->>'quantity')::integer, (item->>'unitCents')::integer,
      (item->>'lineCents')::integer);
    lines_total := lines_total + (item->>'lineCents')::bigint;
  END LOOP;
  IF lines_total <> vo.subtotal_cents THEN
    RAISE EXCEPTION 'VBX_SUBTOTAL_MISMATCH: vendor order % subtotal % differs from its lines %', vo.id, vo.subtotal_cents, lines_total
      USING ERRCODE = '23514';
  END IF;
END
$fn$;

CREATE FUNCTION voxbazaar.vendor_orders_derive_items()
  RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
BEGIN
  PERFORM voxbazaar.derive_order_items(NEW);
  RETURN NULL;
END
$fn$;

CREATE TRIGGER vendor_orders_derive_items
  AFTER INSERT ON voxbazaar.vendor_orders
  FOR EACH ROW EXECUTE FUNCTION voxbazaar.vendor_orders_derive_items();

-- Existing vendor orders are copied with the same validation; inconsistent data stops this migration atomically.
SELECT voxbazaar.derive_order_items(v) FROM voxbazaar.vendor_orders v ORDER BY v.created_at, v.id;

REVOKE ALL ON TABLE voxbazaar.order_items FROM PUBLIC, vb_app;
REVOKE ALL ON SEQUENCE voxbazaar.order_items_id_seq FROM PUBLIC, vb_app;
GRANT SELECT ON TABLE voxbazaar.order_items TO vb_app;
REVOKE ALL ON FUNCTION voxbazaar.derive_order_items(voxbazaar.vendor_orders) FROM PUBLIC;
REVOKE ALL ON FUNCTION voxbazaar.vendor_orders_derive_items() FROM PUBLIC;
