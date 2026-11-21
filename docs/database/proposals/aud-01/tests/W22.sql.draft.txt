-- W22 | stage=AB | role=vb_app | expect=error (VBX_STALE) | F1: approval refused when the seller replaced the data after the reviewer looked at it
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO shops (id, slug, owner_id, name, category, city, state) VALUES ('aud_shop_w22', 'aud-shop-w22', 'aud_applicant', 'Shop W22', 'Ceramics', 'Asheville', 'NC');
INSERT INTO verifications (shop_id) VALUES ('aud_shop_w22');
SELECT data_digest AS seen FROM voxbazaar.submit_verification('aud_applicant', 'aud_shop_w22', '{"legal_name":"Real Person","tin":"111"}') \gset
SELECT data_digest AS now FROM voxbazaar.submit_verification('aud_applicant', 'aud_shop_w22', '{"legal_name":"Someone Else","tin":"999"}') \gset
SELECT session_token AS sm FROM voxbazaar.open_staff_session(vbx_test.login('aud_moderator'), 'aud_moderator', vbx_test.code('aud_moderator', 1)) \gset
SELECT * FROM voxbazaar.review_shop(:'sm', 'aud_shop_w22', 'approved', NULL, NULL, :'seen');
ROLLBACK;
