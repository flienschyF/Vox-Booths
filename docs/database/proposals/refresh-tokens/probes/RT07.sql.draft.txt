-- RT07 | kind=protected | role=vb_app | expect=error (permission denied) | vb_app cannot change a token's owner or expiry after insert
-- Rolled back; runs on a disposable replica only.
BEGIN;
UPDATE refresh_tokens SET expires_at = now() + interval '1 year' WHERE id = 'rt_aud_buyer';
ROLLBACK;
