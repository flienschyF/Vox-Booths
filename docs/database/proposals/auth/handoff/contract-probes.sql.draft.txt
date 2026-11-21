-- Error-mapping probes for BACKEND_HANDOFF_CONTRACT.md. Run as vb_app on a DISPOSABLE replica at state 0010 or 0011
-- (after ../run-tests.sh), in one transaction that is rolled back:
--   psql -X -h /tmp -p <port> -U vb_app -d postgres -At -f contract-probes.sql
-- Prints "case | SQLSTATE | message prefix" for every documented outcome.
BEGIN;
DO $probe$
DECLARE sm text; ss text; su text; ls text; d text; n int; st text; m text;
BEGIN
  ls := vbx_test.login('aud_moderator');
  SELECT session_token INTO sm FROM voxbazaar.open_staff_session(ls, 'aud_moderator', vbx_test.code('aud_moderator', 1));
  SELECT session_token INTO ss FROM voxbazaar.open_staff_session(vbx_test.login('aud_support'), 'aud_support', vbx_test.code('aud_support', 1));
  SELECT session_token INTO su FROM voxbazaar.open_staff_session(vbx_test.login('aud_super_1'), 'aud_super_1', vbx_test.code('aud_super_1', 1));
  -- open_staff_session refusals: 0 rows, never an error
  SELECT count(*) INTO n FROM voxbazaar.open_staff_session(ls, 'aud_moderator', '000000');
  RAISE NOTICE 'open_staff_session wrong code | rows=% | (no error)', n;
  SELECT count(*) INTO n FROM voxbazaar.open_staff_session(vbx_test.login('aud_buyer'), 'aud_moderator', vbx_test.code('aud_moderator', 0));
  RAISE NOTICE 'open_staff_session other user''s login session | rows=% | (no error)', n;
  BEGIN PERFORM voxbazaar.open_staff_session('aud_moderator', '123456');
  EXCEPTION WHEN others THEN GET STACKED DIAGNOSTICS st = RETURNED_SQLSTATE, m = MESSAGE_TEXT;
    RAISE NOTICE 'open_staff_session two-argument form | % | %', st, coalesce(substring(m from '^VBX_[A-Z_]+'), 'no VBX prefix: ' || left(m, 50)); END;
  -- submit_verification
  INSERT INTO voxbazaar.shops (id, slug, owner_id, name, category, city, state, founding) VALUES ('hd_shop', 'hd-shop', 'aud_applicant', 'HD', 'Ceramics', 'Asheville', 'NC', false);
  INSERT INTO voxbazaar.verifications (shop_id) VALUES ('hd_shop');
  BEGIN PERFORM voxbazaar.submit_verification('aud_buyer', 'hd_shop', '{"a":1}');
  EXCEPTION WHEN others THEN GET STACKED DIAGNOSTICS st = RETURNED_SQLSTATE, m = MESSAGE_TEXT; RAISE NOTICE 'submit_verification not owner | % | %', st, substring(m from '^VBX_[A-Z_]+'); END;
  BEGIN PERFORM voxbazaar.submit_verification('aud_applicant', 'hd_shop', '[1,2]');
  EXCEPTION WHEN others THEN GET STACKED DIAGNOSTICS st = RETURNED_SQLSTATE, m = MESSAGE_TEXT; RAISE NOTICE 'submit_verification not an object | % | %', st, substring(m from '^VBX_[A-Z_]+'); END;
  BEGIN PERFORM voxbazaar.submit_verification('aud_seller_a', 'aud_shop_a', '{"a":1}');
  EXCEPTION WHEN others THEN GET STACKED DIAGNOSTICS st = RETURNED_SQLSTATE, m = MESSAGE_TEXT; RAISE NOTICE 'submit_verification no verification row | % | %', st, substring(m from '^VBX_[A-Z_]+'); END;
  SELECT data_digest INTO d FROM voxbazaar.submit_verification('aud_applicant', 'hd_shop', '{"legal_name":"Ä Person","tin":"111"}');
  RAISE NOTICE 'submit_verification ok | digest equals admin SQL expression: % | -', d = (SELECT encode(sha256(convert_to(v.data::text, 'UTF8')), 'hex') FROM voxbazaar.verifications v WHERE v.shop_id = 'hd_shop');
  -- review_shop
  BEGIN PERFORM voxbazaar.review_shop('not-a-token', 'hd_shop', NULL, NULL, true, NULL);
  EXCEPTION WHEN others THEN GET STACKED DIAGNOSTICS st = RETURNED_SQLSTATE, m = MESSAGE_TEXT; RAISE NOTICE 'review_shop no staff session | % | %', st, substring(m from '^VBX_[A-Z_]+'); END;
  BEGIN PERFORM voxbazaar.review_shop(ss, 'hd_shop', NULL, NULL, true, NULL);
  EXCEPTION WHEN others THEN GET STACKED DIAGNOSTICS st = RETURNED_SQLSTATE, m = MESSAGE_TEXT; RAISE NOTICE 'review_shop as Support | % | %', st, substring(m from '^VBX_[A-Z_]+'); END;
  BEGIN PERFORM voxbazaar.review_shop(sm, 'hd_shop', NULL, NULL, NULL, NULL);
  EXCEPTION WHEN others THEN GET STACKED DIAGNOSTICS st = RETURNED_SQLSTATE, m = MESSAGE_TEXT; RAISE NOTICE 'review_shop nothing to change | % | %', st, substring(m from '^VBX_[A-Z_]+'); END;
  BEGIN PERFORM voxbazaar.review_shop(sm, 'hd_shop', 'suspended', 'no', NULL, NULL);
  EXCEPTION WHEN others THEN GET STACKED DIAGNOSTICS st = RETURNED_SQLSTATE, m = MESSAGE_TEXT; RAISE NOTICE 'review_shop reason too short | % | %', st, substring(m from '^VBX_[A-Z_]+'); END;
  BEGIN PERFORM voxbazaar.review_shop(sm, 'no_such_shop', 'approved', NULL, NULL, NULL);
  EXCEPTION WHEN others THEN GET STACKED DIAGNOSTICS st = RETURNED_SQLSTATE, m = MESSAGE_TEXT; RAISE NOTICE 'review_shop unknown shop | % | %', st, substring(m from '^VBX_[A-Z_]+'); END;
  BEGIN PERFORM voxbazaar.review_shop(sm, 'hd_shop', 'approved', NULL, NULL, 'stale-digest');
  EXCEPTION WHEN others THEN GET STACKED DIAGNOSTICS st = RETURNED_SQLSTATE, m = MESSAGE_TEXT; RAISE NOTICE 'review_shop stale digest | % | %', st, substring(m from '^VBX_[A-Z_]+'); END;
  SELECT shop_status INTO m FROM voxbazaar.review_shop(sm, 'hd_shop', 'approved', NULL, NULL, d);
  RAISE NOTICE 'review_shop approve with digest | ok: % | verification %', m, (SELECT status FROM voxbazaar.verifications WHERE shop_id = 'hd_shop');
  BEGIN PERFORM voxbazaar.submit_verification('aud_applicant', 'hd_shop', '{"legal_name":"Someone Else"}');
  EXCEPTION WHEN others THEN GET STACKED DIAGNOSTICS st = RETURNED_SQLSTATE, m = MESSAGE_TEXT; RAISE NOTICE 'submit_verification after verified | % | %', st, substring(m from '^VBX_[A-Z_]+'); END;
  -- create_staff_user
  BEGIN PERFORM voxbazaar.create_staff_user(sm, 'usr_hd1', 'hd1@example.test', vbx_test.pw('aud_buyer'), 'HD One', 'support');
  EXCEPTION WHEN others THEN GET STACKED DIAGNOSTICS st = RETURNED_SQLSTATE, m = MESSAGE_TEXT; RAISE NOTICE 'create_staff_user as Moderator | % | %', st, substring(m from '^VBX_[A-Z_]+'); END;
  BEGIN PERFORM voxbazaar.create_staff_user(su, 'usr_hd1', 'hd1@example.test', vbx_test.pw('aud_buyer'), 'HD One', 'owner');
  EXCEPTION WHEN others THEN GET STACKED DIAGNOSTICS st = RETURNED_SQLSTATE, m = MESSAGE_TEXT; RAISE NOTICE 'create_staff_user bad role | % | %', st, substring(m from '^VBX_[A-Z_]+'); END;
  BEGIN PERFORM voxbazaar.create_staff_user(su, 'usr_hd1', 'aud-buyer@example.test', vbx_test.pw('aud_buyer'), 'HD One', 'support');
  EXCEPTION WHEN others THEN GET STACKED DIAGNOSTICS st = RETURNED_SQLSTATE, m = MESSAGE_TEXT; RAISE NOTICE 'create_staff_user email taken | % | %', st, coalesce(substring(m from '^VBX_[A-Z_]+'), substring(m from 'constraint "([a-z_]+)"')); END;
  BEGIN PERFORM voxbazaar.create_staff_user(su, 'usr_hd1', 'HD1@Example.test', vbx_test.pw('aud_buyer'), 'HD One', 'support');
  EXCEPTION WHEN others THEN GET STACKED DIAGNOSTICS st = RETURNED_SQLSTATE, m = MESSAGE_TEXT; RAISE NOTICE 'create_staff_user email not normalised | % | %', st, coalesce(substring(m from '^VBX_[A-Z_]+'), substring(m from 'constraint "([a-z_]+)"')); END;
  SELECT length(enrollment_token) INTO n FROM voxbazaar.create_staff_user(su, 'usr_hd1', 'hd1@example.test', vbx_test.pw('aud_buyer'), 'HD One', 'support');
  RAISE NOTICE 'create_staff_user ok | enrollment token length % | -', n;
END
$probe$;
ROLLBACK;
