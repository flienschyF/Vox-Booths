-- I15 | role=vb_app | expect=error (products_stock_nonnegative) | Stock can never go below zero
-- Each case runs in its own transaction and is rolled back. Expected outcome is in the header line.
BEGIN;
UPDATE products SET stock = -1 WHERE id='val_p_last';
ROLLBACK;
