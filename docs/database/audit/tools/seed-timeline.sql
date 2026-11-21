-- Timeline consistency of the demo seed (read-only, run as vb_app). Every line must report 0 violations.
SELECT 'T1 order before its buyer account', count(*) FROM orders o JOIN users u ON u.id = o.buyer_id WHERE o.created_at < u.created_at
UNION ALL SELECT 'T2 shop before its owner account', count(*) FROM shops s JOIN users u ON u.id = s.owner_id WHERE s.created_at < u.created_at
UNION ALL SELECT 'T3 product before its shop', count(*) FROM products p JOIN shops s ON s.id = p.shop_id WHERE p.created_at < s.created_at
UNION ALL SELECT 'T4 order line before its product', count(*) FROM order_items i JOIN orders o ON o.id = i.order_id JOIN products p ON p.id = i.product_id WHERE o.created_at < p.created_at
UNION ALL SELECT 'T5 shop order time differs from its order', count(*) FROM vendor_orders v JOIN orders o ON o.id = v.order_id WHERE v.created_at <> o.created_at
UNION ALL SELECT 'T6 status recorded before the order', count(*) FROM order_status_history h JOIN orders o ON o.id = h.order_id WHERE h.recorded_at < o.created_at
UNION ALL SELECT 'T7 history JSON time before the order', count(*) FROM vendor_orders v JOIN orders o ON o.id = v.order_id, jsonb_array_elements(v.history) e WHERE (e->>'at')::timestamptz < o.created_at
UNION ALL SELECT 'T8 history JSON time after the database recorded it', count(*) FROM vendor_orders v, jsonb_array_elements(v.history) e WHERE (e->>'at')::timestamptz > (SELECT max(recorded_at) FROM order_status_history h WHERE h.vendor_order_id = v.id)
UNION ALL SELECT 'T9 refund before its order or after now', count(*) FROM refunds r JOIN orders o ON o.id = r.order_id WHERE r.created_at < o.created_at OR r.created_at > now()
UNION ALL SELECT 'T10 paidAt differs from order time', count(*) FROM orders WHERE (payment->>'paidAt')::timestamptz <> created_at
UNION ALL SELECT 'T11 changed stock without updated_at', count(*) FROM products p WHERE p.id IN (SELECT product_id FROM order_items) AND p.stock IS NOT NULL AND p.updated_at < (SELECT min(created_at) FROM orders)
  AND EXISTS (SELECT 1 FROM vendor_orders v, jsonb_array_elements(v.items) l WHERE l->>'productId' = p.id AND v.status <> 'cancelled')
UNION ALL SELECT 'T12 verification before the shop', count(*) FROM verifications v JOIN shops s ON s.id = v.shop_id WHERE v.submitted_at < s.created_at
UNION ALL SELECT 'T13 history JSON time differs from the database record of the same change', count(*) FROM vendor_orders v, jsonb_array_elements(v.history) e
  WHERE EXISTS (SELECT 1 FROM order_status_history h WHERE h.vendor_order_id = v.id AND h.to_status = e->>'status'
    AND abs(extract(epoch FROM h.recorded_at - (e->>'at')::timestamptz)) > 60);
