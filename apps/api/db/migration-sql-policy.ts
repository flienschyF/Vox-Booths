// Deliberately narrow SQL policy, not an execution sandbox for a malicious migration author.
// Lex quoted values before recognizing comments; reject syntax we cannot safely inspect.
type Token = { kind: 'word' | 'identifier' | 'string' | 'dollar' | 'symbol'; value: string }
function tokenize(sql: string): Token[] {
  const out: Token[] = []
  let i = 0
  const fail = (): never => { throw new Error('unrecognized or unterminated SQL syntax') }
  while (i < sql.length) {
    const ch = sql[i]!
    if (/\s/.test(ch)) { i++; continue }
    if (sql.startsWith('--', i)) { while (i < sql.length && !/[\r\n]/.test(sql[i]!)) i++; continue }
    if (sql.startsWith('/*', i)) {
      let depth = 1; i += 2
      while (i < sql.length && depth) {
        if (sql.startsWith('/*', i)) { depth++; i += 2 }
        else if (sql.startsWith('*/', i)) { depth--; i += 2 }
        else i++
      }
      if (depth) fail()
      continue
    }
    if (ch === "'" || ch === '"') {
      const quote = ch; let value = ''; i++
      let closed = false
      while (i < sql.length) {
        if (sql[i] === quote) {
          if (sql[i + 1] === quote) { value += quote; i += 2; continue }
          i++; closed = true; break
        }
        // Backslash interpretation depends on SQL settings/prefixes: reject it conservatively.
        if (sql[i] === '\\') fail()
        value += sql[i++]
      }
      if (!closed) fail()
      out.push({ kind: quote === "'" ? 'string' : 'identifier', value }); continue
    }
    if (ch === '$') {
      const tag = sql.slice(i).match(/^\$(?:[A-Za-z_][A-Za-z_0-9]*)?\$/)?.[0]
      if (!tag) fail()
      const end = sql.indexOf(tag!, i + tag!.length)
      if (end < 0) fail()
      out.push({kind:'dollar', value:sql.slice(i + tag!.length, end)})
      i = end + tag!.length; continue
    }
    if (/[uU]/.test(ch) && sql[i + 1] === '&' && /['"]/.test(sql[i + 2] || ' ')) fail()
    if (/[A-Za-z_]/.test(ch)) {
      const start = i++
      while (i < sql.length && /[A-Za-z_0-9$]/.test(sql[i]!)) i++
      const value = sql.slice(start, i).toLowerCase()
      if (['e','u','b','x','n'].includes(value) && /['"]/.test(sql[i] || ' ')) fail()
      out.push({kind:'word',value}); continue
    }
    if (/[^\x00-\x7f]/.test(ch) || /[\x00-\x08\x0e-\x1f]/.test(ch)) fail()
    out.push({kind:'symbol',value:ch}); i++
  }
  return out
}
const words = (tokens: Token[]) => tokens.filter(t => t.kind === 'word').map(t => t.value)
// Policy v3 (proposal, AUD-01/auth plan, after the AI cross-session review of revision 5; finding F4).
// Keywords refused anywhere (a quoted identifier such as "drop" is a name, not the keyword, and stays allowed).
const BANNED = ['drop', 'truncate', 'commit', 'rollback', 'concurrently', 'do', 'execute', 'procedure', 'routine', 'merge',
  'reset', 'copy', 'disable', 'owner']
// Callable or relation names refused also when quoted: "set_config" names the same function as set_config, and the
// *_to_xml functions run arbitrary SQL text.
const BANNED_NAMES = ['set_config', 'query_to_xml', 'query_to_xml_and_xmlschema', 'cursor_to_xml', 'table_to_xml', 'dblink',
  'dblink_exec', 'lo_import', 'lo_export', 'pg_settings', 'pg_read_file', 'pg_read_binary_file', 'pg_ls_dir']
// Additionally refused inside a function body: DDL and privilege changes run from PL/pgSQL.
const BANNED_IN_BODY = ['function', 'alter', 'grant', 'revoke', 'create', 'security']
// Inside a body, SET is accepted only as the SET clause directly after UPDATE [ONLY] name[.name] [[AS] alias].
function setIsUpdateClause(tokens: Token[], at: number) {
  const KEYWORDS = ['update', 'only', 'as', 'set', 'from', 'where', 'returning', 'for', 'select', 'into', 'then', 'else', 'loop']
  const isName = (j: number) => { const t = tokens[j]; return !!t && (t.kind === 'word' || t.kind === 'identifier') && !KEYWORDS.includes(t.value) }
  const is = (j: number, w: string) => tokens[j]?.kind === 'word' && tokens[j]!.value === w
  // name[.name] ending at j, then optional ONLY, then UPDATE
  const tableThenUpdate = (j: number) => {
    if (!isName(j)) return false
    j--
    if (tokens[j]?.kind === 'symbol' && tokens[j]!.value === '.') { j--; if (!isName(j)) return false; j-- }
    if (is(j, 'only')) j--
    return is(j, 'update')
  }
  const j = at - 1
  return tableThenUpdate(j) ||                                  // UPDATE t SET / UPDATE s.t SET
    (isName(j) && tableThenUpdate(j - 1)) ||                    // UPDATE s.t alias SET
    (isName(j) && is(j - 1, 'as') && tableThenUpdate(j - 2))    // UPDATE s.t AS alias SET
}
function inspect(tokens: Token[], body = false) {
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!
    if (t.kind === 'dollar') throw new Error('dollar-quoted SQL outside supported function body')
    if (t.kind !== 'word' && t.kind !== 'identifier') continue
    const v = t.value.toLowerCase()
    if (BANNED_NAMES.includes(v)) throw new Error('forbidden statement')
    if (t.kind !== 'word') continue
    if (BANNED.includes(v) || (body && BANNED_IN_BODY.includes(v))) throw new Error('forbidden statement')
    if ((!body && v === 'begin') ||
        (body && v === 'set' && !setIsUpdateClause(tokens, i)) ||
        (v === 'delete' && tokens[i + 1]?.kind === 'word' && tokens[i + 1]?.value === 'from'))
      throw new Error('forbidden statement')
  }
}
// Top-level statement allow-list (first words). Anything else (SET, RESET, ALTER ROLE/ROUTINE/DATABASE, MERGE, COPY,
// COMMENT, SECURITY LABEL, CREATE ROLE/SCHEMA/EXTENSION/VIEW/RULE, ...) is refused. CREATE POLICY is allowed only in the
// shape checked below (policy v5, Bazaar Day migrations 0015-0016).
function statementAllowed(w: string[]) {
  const [a, b, c] = w
  if (a === 'create') return ['table', 'index', 'trigger', 'policy'].includes(b || '') || (b === 'unique' && c === 'index') || (b === 'constraint' && c === 'trigger')
  if (a === 'alter') return b === 'table' || (b === 'default' && c === 'privileges')
  if (a === 'grant' || a === 'revoke') return w.includes('on')   // object privileges only, never role membership
  return ['insert', 'update', 'select'].includes(a || '')
}
// Policy v4 (revision 10, AI cross-session re-review finding L-1, owner-approved 2026-11-16): statement SHAPES.
// - ALTER TABLE: the target is voxbazaar (or unqualified, resolved by the executor's search_path); every comma-separated
//   subcommand starts with ADD, VALIDATE CONSTRAINT or ENABLE ROW LEVEL SECURITY. ENABLE ALWAYS/REPLICA TRIGGER,
//   NO FORCE ROW LEVEL SECURITY, SET SCHEMA, INHERIT, RENAME, SET (storage) and every other subcommand are refused.
// - CREATE TABLE / INDEX / TRIGGER: the target table, and a trigger's function, are voxbazaar or unqualified.
// - GRANT: never WITH GRANT OPTION, never ON ALL ... IN SCHEMA, never TO PUBLIC, never on another schema's objects;
//   on the schema itself only USAGE.
//   REVOKE stays broad (it only removes privileges).
// - ALTER DEFAULT PRIVILEGES: REVOKE only.
// - CREATE POLICY (v5): the table is voxbazaar or unqualified, and the policy names exactly one role, vb_app (TO vb_app before
//   USING / WITH CHECK): never the default PUBLIC, never another role. The expressions pass the same keyword scan as any statement.
function depthZeroParts(tokens: Token[], from: number) {
  const parts: Token[][] = [[]]; let depth = 0
  for (let i = from; i < tokens.length; i++) {
    const t = tokens[i]!
    if (t.kind === 'symbol' && t.value === '(') depth++
    if (t.kind === 'symbol' && t.value === ')') depth--
    if (depth === 0 && t.kind === 'symbol' && t.value === ',') { parts.push([]); continue }
    parts[parts.length - 1]!.push(t)
  }
  return parts
}
// A name at tokens[i]: unqualified, or voxbazaar-qualified. Returns the index after the name, or -1.
function ownName(tokens: Token[], i: number) {
  const t = tokens[i]; if (!t || (t.kind !== 'word' && t.kind !== 'identifier')) return -1
  if (tokens[i + 1]?.kind === 'symbol' && tokens[i + 1]!.value === '.') {
    if (t.value !== 'voxbazaar') return -1
    const n = tokens[i + 2]; return n && (n.kind === 'word' || n.kind === 'identifier') ? i + 3 : -1
  }
  return i + 1
}
function statementShape(st: Token[], w: string[]) {
  const is = (j: number, v: string) => st[j]?.kind === 'word' && st[j]!.value === v
  const bad = () => { throw new Error('unsupported statement') }
  if (w[0] === 'alter' && w[1] === 'table') {
    let i = 2
    if (is(i, 'only')) i++
    const after = ownName(st, i); if (after < 0) bad()
    for (const part of depthZeroParts(st, after)) {
      const k = (j: number) => part[j]?.kind === 'word' ? part[j]!.value : ''
      const ok = k(0) === 'add' || (k(0) === 'validate' && k(1) === 'constraint') ||
        (k(0) === 'enable' && k(1) === 'row' && k(2) === 'level' && k(3) === 'security' && part.length === 4)
      if (!ok) bad()
    }
  }
  if (w[0] === 'create') {
    const onAt = st.findIndex(t => t.kind === 'word' && t.value === 'on')
    const trigger = w[1] === 'trigger' || (w[1] === 'constraint' && w[2] === 'trigger')
    const index = w[1] === 'index' || (w[1] === 'unique' && w[2] === 'index')
    if (w[1] === 'table') { let i = 2; if (is(i, 'if')) i += 3; if (ownName(st, i) < 0) bad() }
    if (trigger || index) { if (onAt < 0) bad(); let i = onAt + 1; if (is(i, 'only')) i++; if (ownName(st, i) < 0) bad() }
    if (trigger) { const f = st.findIndex((t, j) => t.kind === 'word' && t.value === 'function' && is(j - 1, 'execute')); if (f < 0 || ownName(st, f + 1) < 0) bad() }
  }
  if (w[0] === 'create' && w[1] === 'policy') {
    const onAt = st.findIndex(t => t.kind === 'word' && t.value === 'on')
    if (onAt < 0 || ownName(st, onAt + 1) < 0) bad()
    const clause = st.findIndex((t, j) => j > onAt && t.kind === 'word' && (t.value === 'using' || t.value === 'with'))
    const toAt = st.findIndex((t, j) => j > onAt && t.kind === 'word' && t.value === 'to')
    if (toAt < 0 || (clause >= 0 && toAt > clause) || !is(toAt + 1, 'vb_app')) bad()
    const next = st[toAt + 2]
    if (next && !(next.kind === 'word' && (next.value === 'using' || next.value === 'with'))) bad()   // exactly one role
    if (w.includes('public') || w.includes('current_user') || w.includes('session_user')) bad()
  }
  if (w[0] === 'grant') {
    if (w.includes('option') || w.includes('public')) bad()
    // Revision 10 cross-check (L-1 follow-up): on a schema only USAGE. CREATE (or ALL) on voxbazaar would let the grantee
    // add objects that SECURITY DEFINER functions resolve through their pinned search_path.
    const onAt = w.indexOf('on')
    if (w[onAt + 1] === 'schema' && w.slice(1, onAt).join(' ') !== 'usage') bad()
    for (let j = 0; j < st.length; j++) {
      if (is(j, 'in') && is(j + 1, 'schema')) bad()
      if (is(j, 'schema') && !is(j + 1, 'voxbazaar')) bad()
      if (st[j + 1]?.kind === 'symbol' && st[j + 1]!.value === '.' && st[j]!.value !== 'voxbazaar') bad()
    }
  }
  if (w[0] === 'alter' && w[1] === 'default' && w.includes('grant')) bad()
}
function functionPolicy(tokens: Token[]) {
  let i = 1
  const word = (value: string) => tokens[i]?.kind === 'word' && tokens[i]?.value === value
  const take = (value: string) => { if (!word(value)) throw new Error('unsupported function form'); i++ }
  const symbol = (value: string) => { if (tokens[i]?.kind !== 'symbol' || tokens[i]?.value !== value) throw new Error('unsupported function form'); i++ }
  if (word('or')) { take('or'); take('replace') }
  take('function'); take('voxbazaar'); symbol('.')
  if (tokens[i]?.kind !== 'word') throw new Error('unsupported function name')
  i++; symbol('(')
  // Only simple named arguments and qualified SQL types are supported. Defaults and executable expressions are refused.
  while (tokens[i]?.value !== ')') {
    if (!tokens[i] || !((tokens[i]!.kind === 'word' && !['default','select','as'].includes(tokens[i]!.value)) ||
        (tokens[i]!.kind === 'symbol' && ['.',','].includes(tokens[i]!.value)))) throw new Error('unsupported function argument')
    i++
  }
  symbol(')'); take('returns')
  if (word('table')) {
    // Policy v2: RETURNS TABLE (name type, ...) with simple names and (optionally schema-qualified) types only.
    i++; symbol('(')
    let columns = 0
    while (tokens[i]?.value !== ')') {
      if (!tokens[i] || !((tokens[i]!.kind === 'word' && !['default','select','as','setof'].includes(tokens[i]!.value)) ||
          (tokens[i]!.kind === 'symbol' && ['.',','].includes(tokens[i]!.value)))) throw new Error('unsupported return column')
      if (tokens[i]!.kind === 'word') columns++
      i++
    }
    if (columns < 2) throw new Error('unsupported return column')   // at least one "name type" pair
    symbol(')')
  } else {
    if (tokens[i]?.kind !== 'word' || !['trigger','void','integer','boolean','text','bigint'].includes(tokens[i]!.value)) throw new Error('unsupported return type')
    i++
  }
  let language = '', security = '', pinned = false, body: Token | undefined
  while (i < tokens.length) {
    if (word('language') && !language) {
      i++
      if (!word('plpgsql') && !word('sql')) throw new Error('unsupported function language')
      language = tokens[i++]!.value
    } else if (word('security') && !security) {
      i++
      if (!word('definer') && !word('invoker')) throw new Error('unsupported function security')
      security = tokens[i++]!.value
    } else if (word('set') && !pinned) {
      take('set'); take('search_path')
      if (word('to')) i++; else symbol('=')
      take('pg_catalog'); symbol(','); take('voxbazaar'); symbol(','); take('pg_temp')
      pinned = true
    } else if (word('as') && !body) {
      i++
      if (tokens[i]?.kind !== 'dollar') throw new Error('function body must use dollar quoting')
      body = tokens[i++]
    } else throw new Error('unsupported function option or non-exact search_path')
  }
  if (!language || !body || (security === 'definer' && !pinned)) throw new Error('function language/body/pinned search_path required')
  inspect(tokenize(body.value), true)
}
export function assertMigrationPolicy(name: string, sql: string) {
  try {
    const tokens = tokenize(sql)
    let statement: Token[] = []
    const check = () => {
      if (!statement.length) return
      const w = words(statement)
      if (statement[0]?.value === 'create' && (w[1] === 'function' || (w[1] === 'or' && w[2] === 'replace' && w[3] === 'function'))) {
        functionPolicy(statement)
      } else {
        if (!statementAllowed(w)) throw new Error('unsupported statement')
        statementShape(statement, w)
        // EXECUTE FUNCTION is permitted only in a CREATE TRIGGER declaration, never as dynamic SQL.
        const trigger = w[0] === 'create' && (w[1] === 'trigger' || (w[1] === 'constraint' && w[2] === 'trigger'))
        if (w.includes('function') && !trigger && !['revoke','grant'].includes(w[0] || '')) throw new Error('unsupported function form')
        const acl = ['revoke','grant'].includes(w[0] || '') || (w[0] === 'alter' && w[1] === 'default' && w[2] === 'privileges')
        const inspected = statement.filter((t, j) => !(acl && t.kind === 'word' && t.value === 'execute') && !(trigger && t.kind === 'word' && t.value === 'execute' && statement[j + 1]?.value === 'function'))
        inspect(inspected)
      }
      statement = []
    }
    for (const token of tokens) {
      if (token.kind === 'symbol' && token.value === ';') check()
      else statement.push(token)
    }
    if (statement.length) throw new Error('statement terminator required')
  } catch {
    throw new Error('Unsupported destructive/nontransactional migration: ' + name + ' (SQL policy rejected unsupported or unsafe syntax)')
  }
}
