-- RT05 | kind=info | role=vb_app | expect=ok | vb_app can read every token hash (SHA-256 of 32 random bytes: not reversible, but not needed either)
-- Rolled back; runs on a disposable replica only.
BEGIN;
SELECT count(*) AS readable_hashes FROM refresh_tokens;
ROLLBACK;
