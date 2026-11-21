-- W23 | stage=AB | role=vb_app | expect=error (VBX_ALREADY_VERIFIED) | F1: verified identity data cannot be replaced by the seller
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO shops (id, slug, owner_id, name, category, city, state) VALUES ('aud_shop_w23', 'aud-shop-w23', 'aud_applicant', 'Shop W23', 'Ceramics', 'Asheville', 'NC');
INSERT INTO verifications (shop_id) VALUES ('aud_shop_w23');
SELECT data_digest AS d FROM voxbazaar.submit_verification('aud_applicant', 'aud_shop_w23', '{"legal_name":"Real Person","tin":"111"}') \gset
SELECT session_token AS sm FROM voxbazaar.open_staff_session(vbx_test.login('aud_moderator'), 'aud_moderator', vbx_test.code('aud_moderator', 1)) \gset
SELECT shop_status FROM voxbazaar.review_shop(:'sm', 'aud_shop_w23', 'approved', NULL, NULL, :'d') \gset
SELECT * FROM voxbazaar.submit_verification('aud_applicant', 'aud_shop_w23', '{"legal_name":"Someone Else","tin":"999"}');
ROLLBACK;
