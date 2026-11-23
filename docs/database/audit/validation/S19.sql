-- S19 | role=supabase_admin | expect=error (executable by PUBLIC) | control for S18: a function granted to PUBLIC is reported
-- Each case runs in its own transaction and is rolled back. Expected outcome is in the header line.
BEGIN;
CREATE FUNCTION voxbazaar.s19_public_probe() RETURNS int LANGUAGE sql SET search_path = pg_catalog, voxbazaar, pg_temp AS 'SELECT 1';
GRANT EXECUTE ON FUNCTION voxbazaar.s19_public_probe() TO PUBLIC;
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
