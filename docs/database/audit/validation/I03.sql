-- I03 | role=vb_app | expect=error (VBX_ORDER_TOTAL_MISMATCH) | An order without vendor orders is rejected at commit
-- Each case runs in its own transaction and is rolled back. Expected outcome is in the header line.
BEGIN;
INSERT INTO orders (id, buyer_id, email, access_key, contact, address, items_cents, shipping_cents, tax_cents, total_cents, payment) VALUES ('VAL-1','val_buyer','val-buyer@example.test','k','{"fullName":"V"}','{"state":"NC","zip":"28801"}',5600,600,434,6634,'{"provider":"none","status":"paid","paidAt":"2026-11-01T00:00:00Z"}');
SET CONSTRAINTS ALL IMMEDIATE;
ROLLBACK;
