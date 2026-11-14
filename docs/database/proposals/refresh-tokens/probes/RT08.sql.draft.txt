-- RT08 | kind=protected | role=vb_app | expect=error (permission denied) | vb_app cannot delete tokens
-- Rolled back; runs on a disposable replica only.
BEGIN;
DELETE FROM refresh_tokens;
ROLLBACK;
