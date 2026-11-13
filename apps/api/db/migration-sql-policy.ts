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
// Policy v2 (proposal, AUD-01/auth plan): inside a function body, SET is accepted only as the SET clause of an UPDATE
// statement. Walking back from SET to the start of its statement (a semicolon, the body start, or a PL/pgSQL block word)
// must find the word UPDATE. A SET that starts a statement (SET ROLE, SET search_path, IF ... THEN SET ...) stays refused,
// and so does any mention of pg_settings (UPDATE pg_settings changes configuration like SET does).
const STATEMENT_START = ['then', 'else', 'elsif', 'loop', 'begin', 'declare', 'exception']
function setIsUpdateClause(tokens: Token[], at: number) {
  for (let j = at - 1; j >= 0; j--) {
    const t = tokens[j]!
    if (t.kind === 'symbol' && t.value === ';') return false
    if (t.kind !== 'word') continue
    if (t.value === 'update') return true
    if (STATEMENT_START.includes(t.value)) return false
  }
  return false
}
function inspect(tokens: Token[], body = false) {
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!
    if (t.kind === 'dollar') throw new Error('dollar-quoted SQL outside supported function body')
    if (body && t.value === 'pg_settings') throw new Error('forbidden statement')
    if (t.kind !== 'word') continue
    if (['drop','truncate','commit','rollback','concurrently','do','execute','procedure'].includes(t.value) ||
        (!body && t.value === 'begin') || (body && ['reset','set_config','function'].includes(t.value)) ||
        (body && t.value === 'set' && !setIsUpdateClause(tokens, i)) ||
        (t.value === 'delete' && tokens[i + 1]?.kind === 'word' && tokens[i + 1]?.value === 'from'))
      throw new Error('forbidden statement')
  }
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
