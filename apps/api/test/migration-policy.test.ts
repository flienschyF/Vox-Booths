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
