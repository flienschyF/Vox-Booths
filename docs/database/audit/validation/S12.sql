-- S12 | role=vb_app | expect=error (permission denied) | vb_app cannot call SECURITY DEFINER internals
-- Each case runs in its own transaction and is rolled back. Expected outcome is in the header line.
BEGIN;
SELECT voxbazaar.orders_check_totals();
ROLLBACK;
