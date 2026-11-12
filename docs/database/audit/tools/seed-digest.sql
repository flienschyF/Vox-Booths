-- Content digest of the demo seed, excluding random values (access keys, password hashes, row timestamps set by now()).
-- Two seeds of the same commit on fresh databases must print identical lines. Read-only. Run as vb_app.
SELECT 'orders '||md5(string_agg(row(id,created_at,buyer_id,email,contact,address,items_cents,shipping_cents,tax_cents,total_cents,payment)::text, E'\n' ORDER BY id)) FROM orders
UNION ALL SELECT 'vendor_orders '||md5(string_agg(row(id,order_id,shop_id,items,delivery,processing_days,subtotal_cents,shipping_cents,tax_cents,platform_fee_cents,payout_cents,status,carrier,tracking,history,created_at)::text, E'\n' ORDER BY id)) FROM vendor_orders
UNION ALL SELECT 'order_items '||md5(string_agg(row(vendor_order_id,line_no,product_id,title,variant,personalization,quantity,unit_cents,line_cents)::text, E'\n' ORDER BY vendor_order_id,line_no)) FROM order_items
UNION ALL SELECT 'status_history '||md5(string_agg(row(vendor_order_id,from_status,to_status,actor,actor_type,reason,carrier,tracking)::text, E'\n' ORDER BY id)) FROM order_status_history
UNION ALL SELECT 'refunds '||md5(string_agg(row(id,order_id,vendor_order_id,amount_cents,reason,actor,provider_ref,created_at)::text, E'\n' ORDER BY id)) FROM refunds
UNION ALL SELECT 'products '||md5(string_agg(row(id,shop_id,price_cents,sale_price_cents,stock,variants,status)::text, E'\n' ORDER BY id)) FROM products
UNION ALL SELECT 'users '||md5(string_agg(row(id,email,full_name,role,staff_role,shop_id)::text, E'\n' ORDER BY id)) FROM users
UNION ALL SELECT 'shops '||md5(string_agg(row(id,slug,owner_id,status,shipping)::text, E'\n' ORDER BY id)) FROM shops;
