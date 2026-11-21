-- E10 | stage=AB | role=vb_migrator | expect=ok | Worker crash after claim: the mail is not re-offered during the 5-minute lease, then it is
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT voxbazaar.request_password_reset('aud-buyer@example.test');
SELECT id AS mid, payload->>'token' AS link FROM voxbazaar.claim_outbox(10) WHERE to_email = 'aud-buyer@example.test' \gset
SELECT count(*) AS n FROM voxbazaar.claim_outbox(10) \gset
SELECT CASE WHEN :n = 0 THEN 'ok: leased' ELSE vbx_test.fail('leased') END AS check;
UPDATE mail_outbox SET claimed_at = now() - interval '6 minutes' WHERE id = :mid;
SELECT count(*) AS n FROM voxbazaar.claim_outbox(10) WHERE id = :mid \gset
SELECT CASE WHEN :n = 1 THEN 'ok: re-offered after the lease' ELSE vbx_test.fail('re-offered after the lease') END AS check;
ROLLBACK;
