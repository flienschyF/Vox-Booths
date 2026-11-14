-- Database privilege baseline collector, revision 6 (read-only: catalog SELECTs only, no data rows, no credentials).
-- One sorted line per fact. Run as any role that can read the catalogs:  psql -X -At -f collect.sql
--
-- Coverage (revision 6 adds the gaps from review finding F2):
--   * every grantee (not only the vb_* roles), with the grantor and the WITH GRANT OPTION flag, for the database, the
--     schemas voxbazaar / extensions / public, and every relation, column, sequence, function and type in voxbazaar;
--   * owners; role attributes, memberships and per-role settings of the vb_* roles;
--   * SECURITY DEFINER, configuration and an md5 of the source of every voxbazaar function (a changed body is visible);
--   * triggers with their enabled state; row-level-security flags and policies;
--   * default ACLs of any role for voxbazaar or all schemas; parameter ACLs (GRANT SET ON PARAMETER);
--   * publications that include voxbazaar tables; event triggers; large objects; foreign servers and wrappers.
-- An owner's own implicit privileges are not printed (they are implied by the "owner" line; review finding F5: PG17 adds
-- MAINTAIN to them, so printing them would differ between PG16 and PG17). Privileges the owner grants to itself are
-- indistinguishable from them and are not printed either; ownership itself is.
-- Hosted note: "database" lines depend on how the hosted database was created; other lines must match the stage.
WITH ns AS (
  SELECT oid, nspname FROM pg_catalog.pg_namespace WHERE nspname = 'voxbazaar'
), vb AS (
  SELECT oid, rolname FROM pg_catalog.pg_roles WHERE rolname IN ('vb_owner', 'vb_migrator', 'vb_app', 'vb_mailer')
), rname(oid, name) AS (
  SELECT 0::oid, 'PUBLIC' UNION ALL SELECT oid, rolname FROM pg_catalog.pg_roles
), rel AS (
  SELECT c.oid, quote_ident(n.nspname) || '.' || quote_ident(c.relname) AS name, c.relkind, c.relowner, c.relacl,
         c.relrowsecurity, c.relforcerowsecurity
    FROM pg_catalog.pg_class c JOIN ns n ON n.oid = c.relnamespace WHERE c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
), fn AS (
  SELECT p.oid, p.oid::regprocedure::text AS sig, p.proowner, p.proacl, p.prosecdef, p.proconfig, p.prosrc
    FROM pg_catalog.pg_proc p JOIN ns n ON n.oid = p.pronamespace
), acl(kind, object, owner, a) AS (
  SELECT 'database', d.datname::text, d.datdba, pg_catalog.aclexplode(coalesce(d.datacl, pg_catalog.acldefault('d', d.datdba)))
    FROM pg_catalog.pg_database d WHERE d.datname = current_database()
  UNION ALL
  SELECT 'schema', n.nspname::text, n.nspowner, pg_catalog.aclexplode(coalesce(n.nspacl, pg_catalog.acldefault('n', n.nspowner)))
    FROM pg_catalog.pg_namespace n WHERE n.nspname IN ('voxbazaar', 'extensions', 'public')
  UNION ALL
  SELECT 'table', r.name, r.relowner,
         pg_catalog.aclexplode(coalesce(r.relacl, pg_catalog.acldefault((CASE WHEN r.relkind = 'S' THEN 's' ELSE 'r' END)::"char", r.relowner)))
    FROM rel r
  UNION ALL
  SELECT 'function', f.sig, f.proowner, pg_catalog.aclexplode(coalesce(f.proacl, pg_catalog.acldefault('f', f.proowner))) FROM fn f
  UNION ALL
  SELECT 'type', t.oid::regtype::text, t.typowner, pg_catalog.aclexplode(coalesce(t.typacl, pg_catalog.acldefault('T', t.typowner)))
    FROM pg_catalog.pg_type t JOIN ns n ON n.oid = t.typnamespace WHERE t.typtype IN ('c', 'd', 'e', 'r') AND t.typrelid = 0
  UNION ALL
  SELECT 'foreign-server', s.srvname::text, s.srvowner, pg_catalog.aclexplode(coalesce(s.srvacl, pg_catalog.acldefault('S', s.srvowner)))
    FROM pg_catalog.pg_foreign_server s
  UNION ALL
  SELECT 'foreign-wrapper', w.fdwname::text, w.fdwowner, pg_catalog.aclexplode(coalesce(w.fdwacl, pg_catalog.acldefault('F', w.fdwowner)))
    FROM pg_catalog.pg_foreign_data_wrapper w
), facts(line) AS (
  SELECT format('role %s | login=%s super=%s createdb=%s createrole=%s replication=%s bypassrls=%s inherit=%s',
         r.rolname, r.rolcanlogin, r.rolsuper, r.rolcreatedb, r.rolcreaterole, r.rolreplication, r.rolbypassrls, r.rolinherit)
    FROM pg_catalog.pg_roles r WHERE r.oid IN (SELECT oid FROM vb)
  UNION ALL
  SELECT format('member %s | %s | admin=%s', pg_catalog.pg_get_userbyid(m.member), pg_catalog.pg_get_userbyid(m.roleid), m.admin_option)
    FROM pg_catalog.pg_auth_members m WHERE m.member IN (SELECT oid FROM vb) OR m.roleid IN (SELECT oid FROM vb)
  UNION ALL
  SELECT format('role-setting %s | %s | %s', pg_catalog.pg_get_userbyid(s.setrole),
         coalesce((SELECT datname FROM pg_catalog.pg_database WHERE oid = s.setdatabase), '(all databases)'), array_to_string(s.setconfig, ' '))
    FROM pg_catalog.pg_db_role_setting s WHERE s.setrole IN (SELECT oid FROM vb)
  UNION ALL
  SELECT format('%s %s | %s | %s | grantor=%s%s', x.kind, x.object, g.name, (x.a).privilege_type,
         pg_catalog.pg_get_userbyid((x.a).grantor), CASE WHEN (x.a).is_grantable THEN ' | WITH GRANT OPTION' ELSE '' END)
    FROM acl x JOIN rname g ON g.oid = (x.a).grantee
   WHERE NOT ((x.a).grantee = x.owner AND (x.a).grantor = x.owner)
  UNION ALL
  SELECT format('column %s.%s | %s | %s | grantor=%s%s', r.name, quote_ident(at.attname), g.name, (a.x).privilege_type,
         pg_catalog.pg_get_userbyid((a.x).grantor), CASE WHEN (a.x).is_grantable THEN ' | WITH GRANT OPTION' ELSE '' END)
    FROM rel r JOIN pg_catalog.pg_attribute at ON at.attrelid = r.oid AND at.attnum > 0 AND NOT at.attisdropped AND at.attacl IS NOT NULL,
         LATERAL (SELECT pg_catalog.aclexplode(at.attacl) AS x) a JOIN rname g ON g.oid = (a.x).grantee
  UNION ALL
  SELECT format('owner schema | voxbazaar | %s', pg_catalog.pg_get_userbyid(n.nspowner)) FROM pg_catalog.pg_namespace n WHERE n.nspname = 'voxbazaar'
  UNION ALL
  SELECT format('owner %s | %s | %s', CASE r.relkind WHEN 'S' THEN 'sequence' WHEN 'v' THEN 'view' ELSE 'table' END, r.name,
         pg_catalog.pg_get_userbyid(r.relowner)) FROM rel r
  UNION ALL
  SELECT format('owner function | %s | %s', f.sig, pg_catalog.pg_get_userbyid(f.proowner)) FROM fn f
  UNION ALL
  SELECT format('function-meta %s | %s | %s | src-md5=%s', f.sig, CASE WHEN f.prosecdef THEN 'definer' ELSE 'invoker' END,
         coalesce(array_to_string(f.proconfig, ' '), 'no-config'), md5(f.prosrc)) FROM fn f
  UNION ALL
  SELECT format('rls %s | enabled=%s | forced=%s', r.name, r.relrowsecurity, r.relforcerowsecurity) FROM rel r WHERE r.relkind IN ('r', 'p')
  UNION ALL
  SELECT format('policy %s | %s | %s | roles=%s | using-md5=%s | check-md5=%s', r.name, p.polname, p.polcmd,
         (SELECT string_agg(CASE WHEN o = 0 THEN 'PUBLIC' ELSE pg_catalog.pg_get_userbyid(o) END, ',' ORDER BY 1) FROM unnest(p.polroles) o),
         md5(coalesce(pg_catalog.pg_get_expr(p.polqual, p.polrelid), '')), md5(coalesce(pg_catalog.pg_get_expr(p.polwithcheck, p.polrelid), '')))
    FROM rel r JOIN pg_catalog.pg_policy p ON p.polrelid = r.oid
  UNION ALL
  SELECT format('trigger %s | %s | %s | enabled=%s', r.name, t.tgname, t.tgfoid::regprocedure, t.tgenabled)
    FROM rel r JOIN pg_catalog.pg_trigger t ON t.tgrelid = r.oid AND NOT t.tgisinternal
  UNION ALL
  SELECT format('default %s | %s | %s | %s | %s', pg_catalog.pg_get_userbyid(d.defaclrole), coalesce(n.nspname, '(all schemas)'),
         d.defaclobjtype, g.name, a.privilege_type)
    FROM pg_catalog.pg_default_acl d LEFT JOIN pg_catalog.pg_namespace n ON n.oid = d.defaclnamespace,
         LATERAL pg_catalog.aclexplode(d.defaclacl) a JOIN rname g ON g.oid = a.grantee
   WHERE d.defaclnamespace = 0 OR n.nspname = 'voxbazaar' OR d.defaclrole IN (SELECT oid FROM vb)
  UNION ALL
  SELECT format('parameter %s | %s | %s', p.parname, g.name, a.privilege_type)
    FROM pg_catalog.pg_parameter_acl p, LATERAL pg_catalog.aclexplode(p.paracl) a JOIN rname g ON g.oid = a.grantee
  UNION ALL
  SELECT format('publication %s | %s', pb.pubname, r.name)
    FROM pg_catalog.pg_publication_rel pr JOIN pg_catalog.pg_publication pb ON pb.oid = pr.prpubid JOIN rel r ON r.oid = pr.prrelid
  UNION ALL
  SELECT format('publication %s | all tables', pb.pubname) FROM pg_catalog.pg_publication pb WHERE pb.puballtables
  UNION ALL
  SELECT format('publication %s | schema voxbazaar', pb.pubname)
    FROM pg_catalog.pg_publication_namespace pn JOIN pg_catalog.pg_publication pb ON pb.oid = pn.pnpubid JOIN ns n ON n.oid = pn.pnnspid
  UNION ALL
  SELECT format('event-trigger %s | %s | %s | enabled=%s', e.evtname, e.evtevent, e.evtfoid::regprocedure, e.evtenabled)
    FROM pg_catalog.pg_event_trigger e
  UNION ALL
  SELECT format('large-objects | count=%s | with-acl=%s', count(*), count(*) FILTER (WHERE lomacl IS NOT NULL))
    FROM pg_catalog.pg_largeobject_metadata
)
SELECT line FROM facts ORDER BY line COLLATE "C";
