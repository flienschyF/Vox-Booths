-- Database privilege baseline collector (read-only: catalog SELECTs only, no credentials, no data rows).
-- One sorted line per fact, for the roles the application uses (vb_owner, vb_migrator, vb_app, vb_mailer) and PUBLIC,
-- over the private schema voxbazaar. Run as any role that can read the catalogs:  psql -X -At -f collect.sql
-- Line kinds:
--   role       <role> | attributes                        member   <member> | <granted role> | admin option
--   database   <grantee> | <privilege>                    schema   <schema> | <grantee> | <privilege>
--   owner      <kind> | <object> | <owner>                table    <relation> | <grantee> | <privilege>
--   column     <relation>.<column> | <grantee> | <priv>   function <signature> | <grantee> | EXECUTE
--   function-meta <signature> | security | search_path   default  <owner role> | <schema> | <type> | <grantee> | <priv>
--   rls        <relation> | enabled | forced              trigger  <relation> | <trigger> | <function>
-- Hosted note: "database" lines depend on how the hosted database was created; every other kind must match exactly.
WITH roles AS (
  SELECT oid, rolname FROM pg_catalog.pg_roles WHERE rolname IN ('vb_owner', 'vb_migrator', 'vb_app', 'vb_mailer')
), grantee(oid, name) AS (
  SELECT 0::oid, 'PUBLIC' UNION ALL SELECT oid, rolname FROM roles
), ns AS (
  SELECT oid, nspname FROM pg_catalog.pg_namespace WHERE nspname = 'voxbazaar'
), rel AS (
  SELECT c.oid, quote_ident(n.nspname) || '.' || quote_ident(c.relname) AS name, c.relkind, c.relowner, c.relacl,
         c.relrowsecurity, c.relforcerowsecurity
    FROM pg_catalog.pg_class c JOIN ns n ON n.oid = c.relnamespace WHERE c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
), fn AS (
  SELECT p.oid, p.oid::regprocedure::text AS sig, p.proowner, p.proacl, p.prosecdef, p.proconfig
    FROM pg_catalog.pg_proc p JOIN ns n ON n.oid = p.pronamespace
), facts(line) AS (
  SELECT format('role %s | login=%s super=%s createdb=%s createrole=%s replication=%s bypassrls=%s inherit=%s',
         r.rolname, r.rolcanlogin, r.rolsuper, r.rolcreatedb, r.rolcreaterole, r.rolreplication, r.rolbypassrls, r.rolinherit)
    FROM pg_catalog.pg_roles r WHERE r.rolname IN (SELECT rolname FROM roles)
  UNION ALL
  SELECT format('member %s | %s | admin=%s', pg_catalog.pg_get_userbyid(m.member), pg_catalog.pg_get_userbyid(m.roleid), m.admin_option)
    FROM pg_catalog.pg_auth_members m WHERE m.member IN (SELECT oid FROM roles) OR m.roleid IN (SELECT oid FROM roles)
  UNION ALL
  SELECT format('database %s | %s', g.name, a.privilege_type)
    FROM pg_catalog.pg_database d, LATERAL pg_catalog.aclexplode(coalesce(d.datacl, pg_catalog.acldefault('d', d.datdba))) a
    JOIN grantee g ON g.oid = a.grantee WHERE d.datname = current_database()
  UNION ALL
  SELECT format('schema %s | %s | %s', n.nspname, g.name, a.privilege_type)
    FROM pg_catalog.pg_namespace n, LATERAL pg_catalog.aclexplode(coalesce(n.nspacl, pg_catalog.acldefault('n', n.nspowner))) a
    JOIN grantee g ON g.oid = a.grantee WHERE n.nspname IN ('voxbazaar', 'extensions', 'public')
  UNION ALL
  SELECT format('owner schema | voxbazaar | %s', pg_catalog.pg_get_userbyid(n.nspowner)) FROM pg_catalog.pg_namespace n WHERE n.nspname = 'voxbazaar'
  UNION ALL
  SELECT format('owner %s | %s | %s', CASE r.relkind WHEN 'S' THEN 'sequence' WHEN 'v' THEN 'view' ELSE 'table' END, r.name,
         pg_catalog.pg_get_userbyid(r.relowner)) FROM rel r
  UNION ALL
  SELECT format('table %s | %s | %s', r.name, g.name, a.privilege_type)
    FROM rel r, LATERAL pg_catalog.aclexplode(coalesce(r.relacl, pg_catalog.acldefault((CASE WHEN r.relkind = 'S' THEN 's' ELSE 'r' END)::"char", r.relowner))) a
    JOIN grantee g ON g.oid = a.grantee
  UNION ALL
  SELECT format('column %s.%s | %s | %s', r.name, quote_ident(at.attname), g.name, a.privilege_type)
    FROM rel r JOIN pg_catalog.pg_attribute at ON at.attrelid = r.oid AND at.attnum > 0 AND NOT at.attisdropped AND at.attacl IS NOT NULL,
         LATERAL pg_catalog.aclexplode(at.attacl) a JOIN grantee g ON g.oid = a.grantee
  UNION ALL
  SELECT format('rls %s | enabled=%s | forced=%s', r.name, r.relrowsecurity, r.relforcerowsecurity) FROM rel r WHERE r.relkind IN ('r', 'p')
  UNION ALL
  SELECT format('owner function | %s | %s', f.sig, pg_catalog.pg_get_userbyid(f.proowner)) FROM fn f
  UNION ALL
  SELECT format('function %s | %s | %s', f.sig, g.name, a.privilege_type)
    FROM fn f, LATERAL pg_catalog.aclexplode(coalesce(f.proacl, pg_catalog.acldefault('f', f.proowner))) a JOIN grantee g ON g.oid = a.grantee
  UNION ALL
  SELECT format('function-meta %s | %s | %s', f.sig, CASE WHEN f.prosecdef THEN 'definer' ELSE 'invoker' END,
         coalesce(array_to_string(f.proconfig, ' '), 'no-config')) FROM fn f
  UNION ALL
  SELECT format('default %s | %s | %s | %s | %s', pg_catalog.pg_get_userbyid(d.defaclrole), coalesce(n.nspname, '(all schemas)'),
         d.defaclobjtype, g.name, a.privilege_type)
    FROM pg_catalog.pg_default_acl d LEFT JOIN pg_catalog.pg_namespace n ON n.oid = d.defaclnamespace,
         LATERAL pg_catalog.aclexplode(d.defaclacl) a JOIN grantee g ON g.oid = a.grantee
   WHERE d.defaclrole IN (SELECT oid FROM roles)
  UNION ALL
  SELECT format('trigger %s | %s | %s', r.name, t.tgname, t.tgfoid::regprocedure)
    FROM rel r JOIN pg_catalog.pg_trigger t ON t.tgrelid = r.oid AND NOT t.tgisinternal
)
SELECT line FROM facts ORDER BY line COLLATE "C";
