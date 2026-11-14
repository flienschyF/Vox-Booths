import { describe, expect, test } from 'bun:test'
import { assertMigrationPolicy, loadMigrations } from '../db/migration-plan'
const fn = (body: string, options = 'LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, voxbazaar, pg_temp', tag = '$fn$') =>
  'CREATE FUNCTION voxbazaar.probe() RETURNS trigger ' + options + ' AS ' + tag + '\n' + body + '\n' + tag + ';'
const ok = 'BEGIN RETURN NEW; END'
describe('SQL-aware migration policy: PR 47 security regressions', () => {
  test.each([
    ['untrusted trailing schema', fn(ok, 'LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, voxbazaar, pg_temp, public')],
    ['comment-only pin', fn(ok, 'LANGUAGE plpgsql SECURITY DEFINER /* SET search_path = pg_catalog, voxbazaar, pg_temp */')],
    ['comment between SECURITY and DEFINER', fn(ok, 'LANGUAGE plpgsql SECURITY/*gap*/DEFINER')],
    ['single-quoted SQL function', "CREATE FUNCTION voxbazaar.probe() RETURNS integer LANGUAGE sql SECURITY DEFINER AS 'SELECT 1';"],
    ['EXECUTE following dash-dash string', fn("BEGIN\n PERFORM length('--'); EXECUTE 'SELECT 1';\n RETURN NEW; END")],
    ['TRUNCATE following dash-dash string', fn("BEGIN\n PERFORM length('--'); TRUNCATE voxbazaar.probe;\n RETURN NEW; END")],
    ['DELETE with block comment', 'DELETE/**/FROM voxbazaar.probe;'],
    ['nested comments between DELETE and FROM', 'DELETE/* outer /* nested */ end */FROM voxbazaar.probe;'],
    ['unterminated comment', 'SELECT 1; /*'],
    ['unterminated string', "SELECT 'bad;"],
    ['unterminated identifier', 'SELECT "bad;'],
    ['unterminated dollar body', 'CREATE FUNCTION voxbazaar.probe() RETURNS void LANGUAGE sql AS $a$SELECT 1;'],
    ['unsupported escape string', String.raw`SELECT E'unsafe\';`],
    ['unsupported unicode identifier', String.raw`SELECT U&"name";`],
    ['transaction outside function', fn(ok) + 'BEGIN;'],
    ['anonymous quoted DO body', "DO 'BEGIN NULL; END';"],
    ['procedure form', 'CREATE PROCEDURE voxbazaar.probe() LANGUAGE sql AS $$SELECT 1$$;'],
    ['unknown function language', fn(ok, 'LANGUAGE c')],
    ['function without LANGUAGE', fn(ok, 'SECURITY DEFINER SET search_path = pg_catalog, voxbazaar, pg_temp')],
    ['duplicate search path', fn(ok, 'LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, voxbazaar, pg_temp SET search_path = public')],
    ['changing search path inside function', fn('BEGIN SET search_path = public; RETURN NEW; END')],
    ['set_config inside function', fn("BEGIN PERFORM set_config('search_path','public',true); RETURN NEW; END")],
    ['function without semicolon', fn(ok).slice(0,-1)],
    ['ALTER FUNCTION options', 'ALTER FUNCTION voxbazaar.probe() SECURITY DEFINER;'],
  ])('%s is refused', (_name, sql) => expect(() => assertMigrationPolicy('review.sql', sql)).toThrow('Unsupported destructive/nontransactional migration'))
  test.each([
    ['actual comments', '/* DROP /* TRUNCATE */ COMMIT */ SELECT 1; -- BEGIN'],
    ['quoted values and identifiers', `CREATE TABLE voxbazaar."begin" ("drop" text DEFAULT 'DELETE FROM -- /* $$ ''quote''');`],
    ['dash-dash literal without hidden statement', fn("BEGIN PERFORM length('--'); RETURN NEW; END")],
    ['numeric dollar tag', fn(ok, undefined, '$fn_2$')],
    ['options after body', 'CREATE FUNCTION voxbazaar.probe() RETURNS integer AS $$SELECT 1$$ LANGUAGE sql SECURITY DEFINER SET search_path TO pg_catalog, voxbazaar, pg_temp;'],
    ['comment-separated legitimate pin', fn(ok, 'LANGUAGE plpgsql SECURITY/**/DEFINER SET search_path = pg_catalog,/* trusted */voxbazaar,pg_temp')],
  ])('%s remains supported', (_name, sql) => expect(() => assertMigrationPolicy('review.sql', sql)).not.toThrow())
  test('all checksummed migrations remain supported', async () => expect(await loadMigrations()).toHaveLength(7))
})
describe('SQL policy v2 (auth plan proposal): UPDATE ... SET in bodies and row-returning functions', () => {
  const g = (body: string, returns = 'void', options = 'LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, voxbazaar, pg_temp') =>
    'CREATE FUNCTION voxbazaar.probe(p_id text) RETURNS ' + returns + ' ' + options + ' AS $fn$\n' + body + '\n$fn$;'
  test.each([
    ['UPDATE ... SET', g("BEGIN UPDATE voxbazaar.t SET a = 1, b = now() WHERE id = p_id; END")],
    ['UPDATE ... SET after IF ... THEN', g("BEGIN IF p_id IS NOT NULL THEN UPDATE voxbazaar.t SET a = 1 WHERE id = p_id; END IF; END")],
    ['RETURN QUERY UPDATE ... SET ... RETURNING', g("BEGIN RETURN QUERY UPDATE voxbazaar.t m SET a = m.a + 1 WHERE m.id IN (SELECT id FROM voxbazaar.t FOR UPDATE SKIP LOCKED) RETURNING m.id, m.b; END", 'TABLE (id text, b timestamptz)')],
    ['UPDATE with CASE in SET', g("BEGIN UPDATE voxbazaar.t SET a = CASE WHEN a > 1 THEN 0 ELSE a + 1 END WHERE id = p_id; END")],
    ['SQL-language body with two UPDATEs', g("UPDATE voxbazaar.t SET a = 1 WHERE id = p_id; UPDATE voxbazaar.u SET b = 2 WHERE id = p_id;", 'void', 'LANGUAGE sql SET search_path = pg_catalog, voxbazaar, pg_temp')],
    ['RETURNS text', g('BEGIN RETURN p_id; END', 'text')],
    ['RETURNS bigint', g('BEGIN RETURN 1; END', 'bigint')],
    ['RETURNS TABLE with qualified types', g('BEGIN RETURN QUERY SELECT p_id, now(); END', 'TABLE (user_id text, at pg_catalog.timestamptz)')],
  ])('%s is supported', (_name, sql) => expect(() => assertMigrationPolicy('review.sql', sql)).not.toThrow())
  test.each([
    ['SET ROLE after an UPDATE', g("BEGIN UPDATE voxbazaar.t SET a = 1; SET ROLE vb_owner; END")],
    ['SET after THEN', g("BEGIN IF true THEN SET search_path = public; END IF; END")],
    ['SET after ELSE', g("BEGIN IF false THEN NULL; ELSE SET search_path = public; END IF; END")],
    ['SET LOCAL at body start (SQL language)', g('SET LOCAL search_path = public; SELECT 1;', 'void', 'LANGUAGE sql SET search_path = pg_catalog, voxbazaar, pg_temp')],
    ['SET following SELECT ... FOR UPDATE', g("BEGIN PERFORM 1 FROM voxbazaar.t FOR UPDATE; SET ROLE vb_owner; END")],
    ['ALTER ROLE ... SET in a body', g("BEGIN ALTER ROLE vb_app SET search_path = public; END")],
    ['UPDATE pg_settings', g("BEGIN UPDATE pg_settings SET setting = 'public' WHERE name = 'search_path'; END")],
    ['UPDATE pg_catalog.pg_settings', g("BEGIN UPDATE pg_catalog.pg_settings SET setting = 'x' WHERE name = 'work_mem'; END")],
    ['quoted "pg_settings"', g('BEGIN UPDATE "pg_settings" SET setting = 1; END')],
    ['RESET still refused', g('BEGIN UPDATE voxbazaar.t SET a = 1; RESET ROLE; END')],
    ['set_config still refused', g("BEGIN UPDATE voxbazaar.t SET a = set_config('search_path', 'public', true); END")],
    ['RETURNS SETOF', g('BEGIN RETURN; END', 'SETOF voxbazaar.t')],
    ['RETURNS record', g('BEGIN RETURN; END', 'record')],
    ['RETURNS composite row type', g('BEGIN RETURN NULL; END', 'voxbazaar.users')],
    ['RETURNS TABLE with a default', g('BEGIN RETURN; END', "TABLE (a text DEFAULT 'x', b text)")],
    ['RETURNS TABLE without columns', g('BEGIN RETURN; END', 'TABLE ()')],
    ['RETURNS TABLE with a subquery type', g('BEGIN RETURN; END', 'TABLE (a text, b (SELECT 1))')],
    ['ON CONFLICT DO UPDATE SET (DO stays refused)', g("BEGIN INSERT INTO voxbazaar.t VALUES (1) ON CONFLICT (id) DO UPDATE SET a = 1; END")],
  ])('%s is still refused', (_name, sql) => expect(() => assertMigrationPolicy('review.sql', sql)).toThrow('Unsupported destructive/nontransactional migration'))
})
describe('Auth candidate migrations 0008-0011 (proposal, not in manifest.json)', () => {
  test('every candidate matches its pinned SHA-256 and passes the repository SQL policy', async () => {
    const { readFile } = await import('node:fs/promises')
    const { digest } = await import('../db/migration-plan')
    const dir = new URL('../../../docs/database/proposals/auth/executor/', import.meta.url)
    const candidates: { id: string; name: string; draft: string; sha256: string }[] = JSON.parse(await readFile(new URL('candidates.json', dir), 'utf8'))
    expect(candidates.map(c => c.id)).toEqual(['0008', '0009', '0010', '0011'])
    for (const c of candidates) {
      const bytes = await readFile(new URL(c.draft, dir))
      expect(digest(bytes)).toBe(c.sha256)
      expect(() => assertMigrationPolicy(c.name, bytes.toString('utf8'))).not.toThrow()
    }
    expect(await loadMigrations()).toHaveLength(7)   // the candidates are not real migrations yet
  })
})
describe('SQL policy v3 (independent review of revision 5, finding F4)', () => {
  const body = (b: string) => `CREATE FUNCTION voxbazaar.p() RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, voxbazaar, pg_temp AS $fn$\nBEGIN ${b} END\n$fn$;`
  test.each([
    ['UPDATE qualified', body('UPDATE voxbazaar.t SET a = 1;')],
    ['UPDATE unqualified', body('UPDATE t SET a = 1;')],
    ['UPDATE with alias', body('UPDATE voxbazaar.t x SET a = 1 WHERE x.id = 1;')],
    ['UPDATE with AS alias', body('UPDATE voxbazaar.t AS x SET a = 1;')],
    ['UPDATE ONLY', body('UPDATE ONLY voxbazaar.t SET a = 1;')],
    ['RETURN QUERY UPDATE', body('RETURN QUERY UPDATE voxbazaar.t m SET a = 1 RETURNING m.a;')],
    ['quoted keyword as a column name', 'CREATE TABLE voxbazaar.q ("drop" text, "owner" text);'],
    ['object GRANT', 'GRANT SELECT ON voxbazaar.t TO vb_app;'],
  ])('%s is accepted', (_n, sql) => expect(() => assertMigrationPolicy('v3.sql', sql)).not.toThrow())
  test.each([
    ['ALTER ROUTINE in a body (parameter named update)', body('ALTER ROUTINE voxbazaar.victim(update text) SET search_path = public;')],
    ['quoted "set_config" in a body', body(`PERFORM pg_catalog."set_config"('search_path', 'public', true);`)],
    ['query_to_xml dynamic SQL', body(`PERFORM query_to_xml('SELECT 1', true, true, '');`)],
    ['cursor_to_xml', body(`PERFORM cursor_to_xml(c, 1, true, true, '');`)],
    ['second SET after an UPDATE statement', body('UPDATE voxbazaar.t SET a = 1; SET search_path = public;')],
    ['SET inside an UPDATE subquery position', body('UPDATE voxbazaar.t SET a = (SELECT 1) SET b = 2;')],
    ['CREATE inside a body', body('CREATE TABLE voxbazaar.x (a int);')],
    ['GRANT inside a body', body('GRANT SELECT ON voxbazaar.t TO vb_app;')],
    ['ALTER TABLE inside a body', body('ALTER TABLE voxbazaar.t DISABLE TRIGGER g;')],
    ['top-level SET ROLE', 'SET ROLE vb_app;'],
    ['top-level SET search_path', 'SET search_path = public;'],
    ['top-level RESET ROLE', 'RESET ROLE;'],
    ['top-level set_config', "SELECT set_config('role', 'vb_app', false);"],
    ['MERGE ... DELETE', 'MERGE INTO voxbazaar.t USING voxbazaar.u ON true WHEN MATCHED THEN DELETE;'],
    ['ALTER ROUTINE', 'ALTER ROUTINE voxbazaar.f() RESET search_path;'],
    ['ALTER TABLE DISABLE TRIGGER', 'ALTER TABLE voxbazaar.t DISABLE TRIGGER g;'],
    ['ALTER TABLE OWNER TO', 'ALTER TABLE voxbazaar.t OWNER TO vb_app;'],
    ['role membership GRANT', 'GRANT vb_owner TO vb_app;'],
    ['CREATE ROLE', 'CREATE ROLE x;'],
    ['CREATE POLICY', 'CREATE POLICY p ON voxbazaar.t USING (true);'],
    ['CREATE VIEW', 'CREATE VIEW voxbazaar.v AS SELECT 1;'],
    ['ALTER ROLE', 'ALTER ROLE vb_app SET search_path = public;'],
    ['COPY', 'COPY voxbazaar.t FROM STDIN;'],
  ])('%s is refused', (_n, sql) => expect(() => assertMigrationPolicy('v3.sql', sql)).toThrow('Unsupported destructive/nontransactional migration'))
})
