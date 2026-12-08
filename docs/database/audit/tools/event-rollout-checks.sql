-- Bazaar Day rollout (0015-0016): read-only checks for the development project.
-- Counts and booleans only: no row data, names, addresses, hosts or secrets. Run as postgres (or vb_owner reader) with:
--   psql -X -v ON_ERROR_STOP=1 -q -At -F ' = ' -f event-rollout-checks.sql
-- The whole file runs inside a READ ONLY transaction and ends with ROLLBACK, so it cannot change anything.
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '30s';

SELECT 'server_version_num', current_setting('server_version_num');
SELECT 'migrations_applied', count(*)::text FROM voxbazaar.schema_migrations;
SELECT 'migrations_last', max(id) FROM voxbazaar.schema_migrations;
SELECT 'tables_voxbazaar', count(*)::text FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname = 'voxbazaar' AND c.relkind = 'r';
SELECT 'tables_bazaar', count(*)::text FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname = 'voxbazaar' AND c.relkind = 'r' AND c.relname IN ('bazaar_events', 'bazaar_event_status_history', 'event_booths', 'event_booth_status_history');
SELECT 'functions_voxbazaar', count(*)::text FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'voxbazaar';
SELECT 'functions_public_execute', count(*)::text FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = 'voxbazaar' AND has_function_privilege('public', p.oid, 'EXECUTE');
SELECT 'triggers_bazaar_tables', count(*)::text FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'voxbazaar' AND NOT t.tgisinternal AND c.relname IN ('bazaar_events', 'bazaar_event_status_history', 'event_booths', 'event_booth_status_history');
SELECT 'rls_enabled_bazaar_tables', count(*)::text FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname = 'voxbazaar' AND c.relname IN ('bazaar_events', 'bazaar_event_status_history', 'event_booths', 'event_booth_status_history') AND c.relrowsecurity AND NOT c.relforcerowsecurity;
SELECT 'policies_bazaar_tables', count(*)::text FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'voxbazaar' AND c.relname IN ('bazaar_events', 'bazaar_event_status_history', 'event_booths', 'event_booth_status_history');
SELECT 'policies_not_vb_app_only', count(*)::text FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'voxbazaar' AND c.relname IN ('bazaar_events', 'bazaar_event_status_history', 'event_booths', 'event_booth_status_history')
   AND p.polroles <> ARRAY[(SELECT oid FROM pg_roles WHERE rolname = 'vb_app')];
SELECT 'claim_functions_definer_vb_app_only', CASE WHEN count(*) = 0 THEN 'absent' ELSE bool_and(p.prosecdef AND has_function_privilege('vb_app', p.oid, 'EXECUTE')
    AND NOT has_function_privilege('public', p.oid, 'EXECUTE'))::text END
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'voxbazaar' AND p.proname IN ('claim_bazaar_booth', 'withdraw_bazaar_booth');

-- Roles and sessions
SELECT 'vb_migrator_can_login', rolcanlogin::text FROM pg_roles WHERE rolname = 'vb_migrator';
SELECT 'sessions_vb_migrator', count(*)::text FROM pg_stat_activity WHERE usename = 'vb_migrator';
SELECT 'sessions_vb_app', count(*)::text FROM pg_stat_activity WHERE usename = 'vb_app';
SELECT 'supabase_roles_with_schema_usage', count(*)::text FROM pg_roles r
 WHERE r.rolname IN ('anon', 'authenticated', 'service_role') AND has_schema_privilege(r.oid, 'voxbazaar', 'USAGE');
SELECT 'active_super_admins_with_mfa', count(*)::text FROM voxbazaar.users u
  JOIN voxbazaar.staff_mfa m ON m.user_id = u.id AND m.confirmed_at IS NOT NULL
 WHERE u.staff_role = 'super_admin' AND u.status = 'active';

-- Privileges on the Bazaar Day tables (only once they exist; 'absent' before)
SELECT 'vb_app_can_delete_bazaar_tables', CASE WHEN count(*) = 0 THEN 'absent' ELSE bool_or(has_table_privilege('vb_app', c.oid, 'DELETE'))::text END
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'voxbazaar' AND c.relkind = 'r' AND c.relname IN ('bazaar_events', 'bazaar_event_status_history', 'event_booths', 'event_booth_status_history');
SELECT 'vb_app_can_write_booths_or_history', CASE WHEN count(*) = 0 THEN 'absent' ELSE bool_or(has_table_privilege('vb_app', c.oid, 'INSERT') OR has_table_privilege('vb_app', c.oid, 'UPDATE'))::text END
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'voxbazaar' AND c.relkind = 'r'
   AND c.relname IN ('event_booths', 'event_booth_status_history', 'bazaar_event_status_history');
SELECT 'vb_mailer_or_supabase_roles_on_bazaar_tables', CASE WHEN count(*) = 0 THEN 'absent' ELSE bool_or(
    has_table_privilege(r.oid, c.oid, 'SELECT') OR has_table_privilege(r.oid, c.oid, 'INSERT') OR has_table_privilege(r.oid, c.oid, 'UPDATE'))::text END
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace CROSS JOIN pg_roles r
 WHERE n.nspname = 'voxbazaar' AND c.relkind = 'r' AND c.relname IN ('bazaar_events', 'bazaar_event_status_history', 'event_booths', 'event_booth_status_history')
   AND r.rolname IN ('vb_mailer', 'anon', 'authenticated', 'service_role');
SELECT 'vb_app_can_change_bazaar_key_columns', CASE WHEN count(*) = 0 THEN 'absent' ELSE bool_or(has_column_privilege('vb_app', a.attrelid, a.attname, 'UPDATE'))::text END
  FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname = 'voxbazaar' AND (c.relname, a.attname) IN (('bazaar_events', 'id'), ('bazaar_events', 'created_by'), ('bazaar_events', 'created_at'),
   ('event_booths', 'event_id'), ('event_booths', 'shop_id'), ('event_booths', 'status'), ('event_booths', 'claimed_at'));

-- Row counts of every voxbazaar table (counts only; compared before and after: existing tables must not change
-- because of the migrations, new tables must be 0 right after the rollout)
SELECT 'rows ' || c.relname,
       (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from voxbazaar.%I', c.relname), false, true, '')))[1]::text
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname = 'voxbazaar' AND c.relkind = 'r' ORDER BY c.relname;

ROLLBACK;
