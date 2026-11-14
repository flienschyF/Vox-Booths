-- AUD-01b phase 2 probes: direct writes vb_app can still make AFTER candidates 0008-0011. Read-only in effect: one
-- transaction, rolled back. Run as vb_app on a disposable replica at state 0011 (after ../../auth/run-tests.sh):
--   psql -X -h /tmp -p <port> -U vb_app -d postgres -At -f probes.sql
-- Every line printed is a privilege bypass that phase 2 must close (expected today: all succeed).
BEGIN;
UPDATE voxbazaar.products SET status = 'removed', moderation_reason = 'staff removed' WHERE id = (SELECT id FROM voxbazaar.products ORDER BY id LIMIT 1) RETURNING 'P2-01 product removed without a staff session:', id;
UPDATE voxbazaar.products SET status = 'published', featured = true, moderation_reason = '' WHERE status = 'removed' RETURNING 'P2-02 removed listing republished and featured:', id;
INSERT INTO voxbazaar.settings (key, value) VALUES ('platformFeeRate', '0'::jsonb) ON CONFLICT (key) DO UPDATE SET value = excluded.value RETURNING 'P2-03 platform fee changed:', key, value;
INSERT INTO voxbazaar.audit_log (actor, action) VALUES ('aud-super-1@example.test', 'Settings updated: platformFeeRate') RETURNING 'P2-04 audit entry under a staff member''s name:', actor;
INSERT INTO voxbazaar.reports (id, target_type, target_id, target, reason, details, reporter, status, note)
VALUES ('rpt_probe', 'product', 'val_p_a1', 'probe', 'other', '', 'probe', 'dismissed', 'closed by app') RETURNING 'P2-05 report created already dismissed:', id;
UPDATE voxbazaar.reports SET status = 'open', note = 'reopened' WHERE id = 'rpt_probe' RETURNING 'P2-06 report status changed without a staff session:', id;
INSERT INTO voxbazaar.categories (slug, name, image, position) VALUES ('vbx-probe', 'Probe', '', 99) RETURNING 'P2-07 category created:', slug;
UPDATE voxbazaar.categories SET active = false WHERE slug = 'vbx-probe' RETURNING 'P2-08 category deactivated:', slug;
ROLLBACK;
