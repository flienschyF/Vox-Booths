-- S17 | role=supabase_admin | expect=error (vb_mailer is usable by) | an ADMIN-only membership in vb_mailer held by another role than the named operator is refused
-- Each case runs in its own transaction and is rolled back. Expected outcome is in the header line.
BEGIN;
GRANT vb_mailer TO vb_app WITH ADMIN TRUE, INHERIT FALSE, SET FALSE;
DO $s15$
DECLARE bad text;
BEGIN
  SELECT string_agg(h.rolname || CASE WHEN m.inherit_option THEN ' INHERIT' ELSE '' END || CASE WHEN m.set_option THEN ' SET' ELSE '' END, ', ')
    INTO bad
    FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.roleid JOIN pg_roles h ON h.oid = m.member
   WHERE r.rolname = 'vb_mailer'
     AND (m.inherit_option OR m.set_option
          OR h.rolname <> coalesce(substring(shobj_description(r.oid, 'pg_authid') from '^voxbazaar bootstrap_operator=([a-z_][a-z0-9_]*)$'), 'postgres'));
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'vb_mailer is usable by: %', bad; END IF;
  IF EXISTS (SELECT 1 FROM pg_auth_members m JOIN pg_roles h ON h.oid = m.member WHERE h.rolname = 'vb_mailer') THEN
    RAISE EXCEPTION 'vb_mailer is a member of another role';
  END IF;
END
$s15$;
ROLLBACK;
