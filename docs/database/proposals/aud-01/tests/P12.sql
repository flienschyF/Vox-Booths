-- P12 | stage=B | role=vb_app | expect=error (permission denied) | F1: after 0010 vb_app cannot change a verification directly (status or data)
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO verifications (shop_id) VALUES ('aud_shop_b');
UPDATE verifications SET data = '{"legal_name":"Someone Else","tin":"999"}' WHERE shop_id = 'aud_shop_b';
ROLLBACK;
