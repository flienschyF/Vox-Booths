-- Read-only schema fingerprint: per section, a row count and an MD5 of all definitions sorted with COLLATE "C".
-- Equal output on two databases means equal voxbazaar definitions, ACLs, vb_* roles and migration history.
WITH
rel AS (
  SELECT c.oid, c.relname, c.relkind, c.relrowsecurity, pg_catalog.pg_get_userbyid(c.relowner) AS owner
  FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'voxbazaar'),
s_rel AS (SELECT relkind::text || ' ' || relname || ' owner=' || owner || ' rls=' || relrowsecurity AS t FROM rel),
s_col AS (
  SELECT r.relname || '.' || a.attname || ' ' || pg_catalog.format_type(a.atttypid, a.atttypmod)
         || ' notnull=' || a.attnotnull || ' default=' || coalesce(pg_catalog.pg_get_expr(d.adbin, d.adrelid), '-')
         || ' identity=' || a.attidentity::text || ' generated=' || a.attgenerated::text AS t
  FROM rel r JOIN pg_catalog.pg_attribute a ON a.attrelid = r.oid AND a.attnum > 0 AND NOT a.attisdropped
  LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid = r.oid AND d.adnum = a.attnum
  WHERE r.relkind IN ('r','p','v','m')),
s_con AS (
  SELECT r.relname || ' ' || co.conname || ' ' || co.contype::text || ' ' || pg_catalog.pg_get_constraintdef(co.oid) AS t
  FROM pg_catalog.pg_constraint co JOIN rel r ON r.oid = co.conrelid
  WHERE co.contype <> 'n'),
s_idx AS (
  SELECT pg_catalog.pg_get_indexdef(i.indexrelid) AS t
  FROM pg_catalog.pg_index i JOIN rel r ON r.oid = i.indrelid),
s_trg AS (
  SELECT pg_catalog.pg_get_triggerdef(tg.oid) || ' enabled=' || tg.tgenabled::text AS t
  FROM pg_catalog.pg_trigger tg JOIN rel r ON r.oid = tg.tgrelid WHERE NOT tg.tgisinternal),
s_fun AS (
  SELECT p.proname || '(' || pg_catalog.pg_get_function_identity_arguments(p.oid) || ') returns '
         || pg_catalog.pg_get_function_result(p.oid) || ' secdef=' || p.prosecdef || ' volatile=' || p.provolatile::text
         || ' config=' || coalesce(array_to_string(p.proconfig, ';'), '-') || ' owner=' || pg_catalog.pg_get_userbyid(p.proowner)
         || ' src_md5=' || md5(p.prosrc) AS t
  FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'voxbazaar'),
s_typ AS (
  SELECT t.typname || ' ' || t.typtype::text || ' owner=' || pg_catalog.pg_get_userbyid(t.typowner)
         || coalesce(' labels=' || (SELECT string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder) FROM pg_catalog.pg_enum e WHERE e.enumtypid = t.oid), '') AS t
  FROM pg_catalog.pg_type t JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
  WHERE n.nspname = 'voxbazaar' AND t.typtype IN ('e','d','c') AND (t.typtype <> 'c' OR t.typrelid = 0)),
-- MAINTAIN (new in PostgreSQL 17) is excluded so a PG16 replica and the PG17 target are comparable.
s_acl AS (
  SELECT 'rel ' || r.relname || ' ' || coalesce(pg_catalog.pg_get_userbyid(nullif(a.grantee, 0)), 'PUBLIC') || ' ' || a.privilege_type
         || ' grantable=' || a.is_grantable AS t
  FROM rel r CROSS JOIN LATERAL pg_catalog.aclexplode(coalesce((SELECT relacl FROM pg_catalog.pg_class WHERE oid = r.oid),
                                                       pg_catalog.acldefault((CASE WHEN r.relkind = 'S' THEN 's' ELSE 'r' END)::"char",
                                                       (SELECT relowner FROM pg_catalog.pg_class WHERE oid = r.oid)))) a
  WHERE r.relkind IN ('r','p','v','m','S') AND a.privilege_type <> 'MAINTAIN'
  UNION ALL
  SELECT 'col ' || r.relname || '.' || att.attname || ' ' || coalesce(pg_catalog.pg_get_userbyid(nullif(a.grantee, 0)), 'PUBLIC') || ' ' || a.privilege_type
  FROM rel r JOIN pg_catalog.pg_attribute att ON att.attrelid = r.oid AND att.attacl IS NOT NULL
  CROSS JOIN LATERAL pg_catalog.aclexplode(att.attacl) a
  UNION ALL
  SELECT 'fun ' || p.proname || '(' || pg_catalog.pg_get_function_identity_arguments(p.oid) || ') '
         || coalesce(pg_catalog.pg_get_userbyid(nullif(a.grantee, 0)), 'PUBLIC') || ' ' || a.privilege_type
  FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
  CROSS JOIN LATERAL pg_catalog.aclexplode(coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))) a
  WHERE n.nspname = 'voxbazaar'
  UNION ALL
  SELECT 'nsp voxbazaar ' || coalesce(pg_catalog.pg_get_userbyid(nullif(a.grantee, 0)), 'PUBLIC') || ' ' || a.privilege_type
  FROM pg_catalog.pg_namespace n CROSS JOIN LATERAL pg_catalog.aclexplode(coalesce(n.nspacl, pg_catalog.acldefault('n', n.nspowner))) a
  WHERE n.nspname = 'voxbazaar'
  UNION ALL
  SELECT 'defacl ' || pg_catalog.pg_get_userbyid(d.defaclrole) || ' ' || d.defaclobjtype::text || ' ' || coalesce(d.defaclacl::text, '-')
  FROM pg_catalog.pg_default_acl d WHERE d.defaclnamespace = (SELECT oid FROM pg_catalog.pg_namespace WHERE nspname = 'voxbazaar')),
s_hist AS (SELECT id || ' ' || name || ' ' || sha256 || ' by=' || applied_by AS t FROM voxbazaar.schema_migrations),
s_mem AS (
  SELECT m.roleid::regrole::text || ' <- ' || m.member::regrole::text || ' grantor=' || m.grantor::regrole::text
         || ' admin=' || m.admin_option || ' set=' || m.set_option || ' inherit=' || m.inherit_option AS t
  FROM pg_catalog.pg_auth_members m
  WHERE m.roleid IN (SELECT oid FROM pg_catalog.pg_roles WHERE rolname LIKE 'vb\_%')
     OR m.member IN (SELECT oid FROM pg_catalog.pg_roles WHERE rolname LIKE 'vb\_%')),
s_role AS (
  SELECT rolname || ' super=' || rolsuper || ' createdb=' || rolcreatedb || ' createrole=' || rolcreaterole || ' repl=' || rolreplication
         || ' bypassrls=' || rolbypassrls || ' inherit=' || rolinherit || ' login=' || rolcanlogin
         || ' config=' || coalesce(array_to_string(rolconfig, ';'), '-') AS t
  FROM pg_catalog.pg_roles WHERE rolname LIKE 'vb\_%'),
sections AS (
  SELECT 'relations' AS s, t FROM s_rel UNION ALL SELECT 'columns', t FROM s_col UNION ALL SELECT 'constraints', t FROM s_con
  UNION ALL SELECT 'indexes', t FROM s_idx UNION ALL SELECT 'triggers', t FROM s_trg UNION ALL SELECT 'functions', t FROM s_fun
  UNION ALL SELECT 'types', t FROM s_typ UNION ALL SELECT 'acl', t FROM s_acl UNION ALL SELECT 'history', t FROM s_hist
  UNION ALL SELECT 'memberships', t FROM s_mem UNION ALL SELECT 'roles', t FROM s_role)
SELECT json_object_agg(s, json_build_object('count', n, 'md5', h) ORDER BY s) AS fingerprint
FROM (SELECT s, count(*) AS n, md5(string_agg(t, E'\n' ORDER BY t COLLATE "C")) AS h FROM sections GROUP BY s) x;
