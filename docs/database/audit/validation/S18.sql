-- S18 | role=vb_app | expect=ok | no function in schema voxbazaar is executable by PUBLIC (owner review of PR #84)
-- Each case runs in its own transaction and is rolled back. Expected outcome is in the header line.
-- Until now this relied on the 0004 default privileges and on the runner creating every function as vb_owner.
BEGIN;
DO $s18$
DECLARE bad text;
BEGIN
  SELECT string_agg(p.oid::regprocedure::text, ', ' ORDER BY p.oid::regprocedure::text) INTO bad
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'voxbazaar' AND has_function_privilege('public', p.oid, 'EXECUTE');
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'executable by PUBLIC: %', bad; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'voxbazaar') THEN
    RAISE EXCEPTION 'no functions found in voxbazaar (wrong database?)';
  END IF;
END
$s18$;
ROLLBACK;
