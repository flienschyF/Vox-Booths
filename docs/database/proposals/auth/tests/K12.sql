-- K12 | stage=AB | role=vb_migrator | expect=ok | Lineage is recorded: each rotation links the old token to its replacement
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT session_id AS t0_sid, refresh_token AS t0 FROM voxbazaar.issue_verified_login('aud_buyer', vbx_test.pw('aud_buyer')) \gset
SELECT refresh_token AS t1 FROM voxbazaar.rotate_login_session(:'t0') \gset
SELECT refresh_token AS t2 FROM voxbazaar.rotate_login_session(:'t1') \gset
SELECT CASE WHEN (SELECT count(*) FROM refresh_tokens WHERE session_id = :'t0_sid') = 3 AND (SELECT count(*) FROM refresh_tokens WHERE session_id = :'t0_sid' AND replaced_by IS NOT NULL) = 2 THEN 'ok: chain of 3' ELSE vbx_test.fail('chain of 3') END AS check;
ROLLBACK;
