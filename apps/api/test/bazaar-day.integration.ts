// Bazaar Day migrations 0015-0016: real-database checks. Runs ONLY against the disposable cluster that
// docs/database/audit/tools/verify-bazaar-day.sh creates (it checks cluster_name = 'vbx-bazaar-verify'). Fixtures are
// written as the local bootstrap superuser; everything under test runs as vb_app with a transaction-local actor, as the API
// will. Not discovered by `bun test`.
import { SQL, type TransactionSQL } from 'bun'

const port = Number(process.env.VBX_EV_PORT), socket = process.env.VBX_EV_SOCKET!, appPw = process.env.VBX_EV_APP_PASSWORD!
const su = new SQL({ path: socket + '/.s.PGSQL.' + port, username: 'supabase_admin', database: 'postgres', max: 2 })
const app = () => new SQL({ hostname: '127.0.0.1', port, username: 'vb_app', password: appPw, database: 'postgres', max: 1, tls: false })
const A = app(), B = app()
let passed = 0, failed = 0
const ok = (name: string) => { passed++; console.log('PASS ' + name) }
const bad = (name: string, info: string) => { failed++; console.log('FAIL ' + name + ' :: ' + info) }
type Kind = 'seller' | 'staff' | null
type Tx = TransactionSQL
// Row shapes of the queries below (the template tag is generic: tx<Row[]>`select ...`).
interface IdRow { id: string }
interface NameRow { name: string }
interface CountRow { n: number }
interface OneRow { one: number }
interface ClusterRow { cluster: string }
interface VersionRow { v: number; ver: string }
interface ClaimResultRow { r: string }
interface BoothRow { shop_id: string; status: string }
interface EventStateRow { created_by: string; status: string }
interface BoothStateRow { status: string; claimed_at: Date }
interface ClaimedAtRow { claimed_at: Date }
interface HistoryRow { from_status: string | null; to_status: string; actor: string; actor_type: string }
interface SchemaStateRow { a: string | null; b: string | null; c: string | null; d: string | null; e: string | null; f: string | null; old_functions: number }
interface PrivilegeRow {
  public_execute: number; rls_on: number; others_read: number; app_delete: number
  app_write_booths_history: number; policies_not_vb_app_only: number; claim_fns: number
}
// What a rejected query carries (Bun SQL / Postgres errors): message plus a code in errno or code.
interface DbError { message?: string; errno?: string | number; code?: string | number }
const dbError = (e: unknown): DbError => (typeof e === 'object' && e !== null ? (e as DbError) : { message: String(e) })
async function act<T>(who: string | null, kind: Kind, fn: (tx: Tx) => Promise<T>, conn = A): Promise<T> {
  return conn.begin(async (tx: Tx) => {
    if (who) await tx`select set_config('vbx.actor', ${who}, true)`
    if (kind) await tx`select set_config('vbx.actor_type', ${kind}, true)`
    return fn(tx)
  })
}
async function expectOk(name: string, fn: () => Promise<unknown>) {
  try { await fn(); ok(name) } catch (e: unknown) { bad(name, String(dbError(e).message ?? e)) }
}
async function expectErr(name: string, needle: string, fn: () => Promise<unknown>) {
  try { await fn(); bad(name, 'succeeded, expected ' + needle) }
  catch (e: unknown) { const d = dbError(e); const m = String(d.message ?? e) + ' ' + String(d.errno ?? d.code ?? ''); m.includes(needle) ? ok(name) : bad(name, m) }
}
const check = (name: string, cond: boolean, info: unknown = '') => cond ? ok(name) : bad(name, JSON.stringify(info))
const hist = async (table: string, where: string, args: string[]): Promise<HistoryRow[]> =>
  [...await su.unsafe<HistoryRow[]>(`select from_status, to_status, actor, actor_type from voxbazaar.${table} where ${where} order by id`, args)]

const [{ cluster }] = await su<ClusterRow[]>`select current_setting('cluster_name') as cluster`
if (cluster !== 'vbx-bazaar-verify') throw new Error('not the disposable bazaar-verify cluster; refusing')
const [{ v, ver }] = await su<VersionRow[]>`select current_setting('server_version_num')::int as v, version() as ver`
console.log('server_version_num ' + v + ' :: ' + ver)

// Fixtures (superuser): sellers s1..s9 each with an approved shop, one with a pending shop, one disabled member, one non-staff admin-like member.
const H = '$argon2id$v=19$m=65536,t=2,p=1$c2FsdHNhbHQ$aGFzaGhhc2hoYXNo'
const sellers = Array.from({ length: 9 }, (_, i) => 's' + (i + 1))
for (const s of [...sellers, 'pend', 'off', 'member']) {
  // on conflict: the verify script runs this file a second time after reverse + forward again, on the same fixtures
  await su`insert into voxbazaar.users (id, email, password_hash, full_name) values (${'usr_' + s}, ${s + '@example.test'}, ${H}, ${'Member ' + s}) on conflict (id) do nothing`
  if (s !== 'member') await su`insert into voxbazaar.shops (id, slug, owner_id, name, city, state, status) values (${'shp_' + s}, ${s + '-shop'}, ${'usr_' + s}, ${'Shop ' + s}, 'Pittsburgh', 'PA', ${s === 'pend' ? 'pending' : 'approved'}) on conflict (id) do nothing`
}
await su`update voxbazaar.users set status = 'disabled' where id = 'usr_off'`
const [{ id: STAFF }] = await su<IdRow[]>`select id from voxbazaar.users where staff_role = 'super_admin' and status = 'active' order by id limit 1`
const future = (days: number) => new Date(Date.now() + days * 86400e3).toISOString()
const evIns = (id: string, extra: Record<string, unknown> = {}) => (tx: Tx) => tx`insert into voxbazaar.bazaar_events ${tx({
  id, slug: id.replace('bzd_', 'day-'), name: 'Saturday Bazaar Day', theme: 'Spring makers', starts_at: future(10), ends_at: future(10.3),
  time_zone: 'America/New_York', capacity: 3, claim_closes_at: future(8), ...extra })}`
const publish = (id: string) => act(STAFF, 'staff', (tx: Tx) => tx`update voxbazaar.bazaar_events set status = 'published' where id = ${id}`)
const claim = (seller: string, ev: string, conn = A) => act('usr_' + seller, 'seller', (tx: Tx) => tx<ClaimResultRow[]>`select voxbazaar.claim_bazaar_booth(${ev}, ${'shp_' + seller}) as r`, conn)
const withdraw = (seller: string, ev: string, conn = A) => act('usr_' + seller, 'seller', (tx: Tx) => tx<ClaimResultRow[]>`select voxbazaar.withdraw_bazaar_booth(${ev}, ${'shp_' + seller}) as r`, conn)
const claimedCount = async (ev: string) => (await su<CountRow[]>`select count(*)::int as n from voxbazaar.event_booths where event_id = ${ev} and status = 'claimed'`)[0].n

// ---------- schema: the old objects are gone, the new ones exist ----------
{ const [r] = await su<SchemaStateRow[]>`select to_regclass('voxbazaar.event_organizers') as a, to_regclass('voxbazaar.event_tenant_applications') as b,
    to_regclass('voxbazaar.bazaar_events') as c, to_regclass('voxbazaar.event_booths') as d,
    to_regclass('voxbazaar.bazaar_event_status_history') as e, to_regclass('voxbazaar.event_booth_status_history') as f,
    (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'voxbazaar' and (p.proname like 'event\_organizer%' or p.proname like 'event\_tenant%' or p.proname = 'event_actor_valid')) as old_functions`
  check('organizer and tenant-application tables and functions do not exist; the four Bazaar Day tables do',
    !r.a && !r.b && !!r.c && !!r.d && !!r.e && !!r.f && r.old_functions === 0, r) }

// ---------- Bazaar Day: who may create and change ----------
await expectErr('insert without an actor is refused', 'VBX_ACTOR_REQUIRED', () => act(null, null, evIns('bzd_none1')))
await expectErr('a seller cannot create a Bazaar Day (guard trigger, before the policy)', 'VBX_STAFF_REQUIRED', () => act('usr_s1', 'seller', evIns('bzd_sell1')))
await expectErr('a member posing as staff cannot create one', 'VBX_STAFF_REQUIRED', () => act('usr_member', 'staff', evIns('bzd_pose1')))
await expectErr('staff cannot set created_by or status on insert (column privileges)', 'permission denied', () => act(STAFF, 'staff', evIns('bzd_cols1', { created_by: 'usr_s1' })))
await expectErr('staff cannot insert status directly', 'permission denied', () => act(STAFF, 'staff', evIns('bzd_cols2', { status: 'published' })))
await expectErr('unknown time zone is refused', 'VBX_INVALID_TIME_ZONE', () => act(STAFF, 'staff', evIns('bzd_tz001', { time_zone: 'Mars/Olympus' })))
await expectErr('capacity must be above zero', '23514', () => act(STAFF, 'staff', evIns('bzd_cap01', { capacity: 0 })))
await expectErr('ends_at must be after starts_at', '23514', () => act(STAFF, 'staff', evIns('bzd_end01', { ends_at: future(9) })))
await expectErr('claim_closes_at must not be after starts_at', '23514', () => act(STAFF, 'staff', evIns('bzd_clo01', { claim_closes_at: future(11) })))
await expectOk('staff creates a draft Bazaar Day', () => act(STAFF, 'staff', evIns('bzd_main1')))
await expectErr('duplicate slug is refused', '23505', () => act(STAFF, 'staff', evIns('bzd_dup01', { slug: 'day-main1' })))
{ const [e] = await su<EventStateRow[]>`select created_by, status from voxbazaar.bazaar_events where id = 'bzd_main1'`
  check('created_by is the acting staff member and status is draft', e.created_by === STAFF && e.status === 'draft', e) }
{ const asSeller = await act('usr_s1', 'seller', (tx: Tx) => tx<IdRow[]>`select id from voxbazaar.bazaar_events where id = 'bzd_main1'`)
  const asStaff = await act(STAFF, 'staff', (tx: Tx) => tx<IdRow[]>`select id from voxbazaar.bazaar_events where id = 'bzd_main1'`)
  const anon = await act(null, null, (tx: Tx) => tx<IdRow[]>`select id from voxbazaar.bazaar_events where id = 'bzd_main1'`)
  check('a draft is visible to staff only (RLS)', asSeller.length === 0 && anon.length === 0 && asStaff.length === 1, { asSeller: asSeller.length, anon: anon.length, asStaff: asStaff.length }) }
await expectErr('claiming a draft is refused', 'VBX_EVENT_NOT_PUBLISHED', () => claim('s1', 'bzd_main1'))
await expectErr('draft -> completed is refused (not a status)', '23514', () => act(STAFF, 'staff', (tx: Tx) => tx`update voxbazaar.bazaar_events set status = 'completed' where id = 'bzd_main1'`))
await expectOk('staff publishes', () => publish('bzd_main1'))
{ const r = await act('usr_s1', 'seller', (tx: Tx) => tx<IdRow[]>`update voxbazaar.bazaar_events set name = 'Mine now' where id = 'bzd_main1' returning id`)
  const [e] = await su<NameRow[]>`select name from voxbazaar.bazaar_events where id = 'bzd_main1'`
  check('a seller cannot change a published Bazaar Day (policy hides the row from UPDATE)', r.length === 0 && e.name === 'Saturday Bazaar Day', { r: r.length, e }) }
await expectErr('slug is locked after publish', 'VBX_SLUG_LOCKED', () => act(STAFF, 'staff', (tx: Tx) => tx`update voxbazaar.bazaar_events set slug = 'renamed' where id = 'bzd_main1'`))
await expectErr('published -> draft is refused', 'VBX_INVALID_TRANSITION', () => act(STAFF, 'staff', (tx: Tx) => tx`update voxbazaar.bazaar_events set status = 'draft' where id = 'bzd_main1'`))
await expectErr('vb_app cannot change created_by', 'permission denied', () => act(STAFF, 'staff', (tx: Tx) => tx`update voxbazaar.bazaar_events set created_by = 'usr_s1' where id = 'bzd_main1'`))
await expectErr('vb_app cannot delete a Bazaar Day', 'permission denied', () => act(STAFF, 'staff', (tx: Tx) => tx`delete from voxbazaar.bazaar_events where id = 'bzd_main1'`))
await expectErr('vb_app cannot write event history', 'permission denied', () => act(STAFF, 'staff', (tx: Tx) =>
  tx`insert into voxbazaar.bazaar_event_status_history (event_id, to_status, actor, actor_type) values ('bzd_main1', 'cancelled', 'x', 'staff')`))

// ---------- claim: who and when ----------
await expectErr('claim without an actor is refused', 'VBX_ACTOR_REQUIRED', () => act(null, null, (tx: Tx) => tx`select voxbazaar.claim_bazaar_booth('bzd_main1', 'shp_s1')`))
await expectErr('claim as staff actor type is refused', 'VBX_ACTOR_REQUIRED', () => act(STAFF, 'staff', (tx: Tx) => tx`select voxbazaar.claim_bazaar_booth('bzd_main1', 'shp_s1')`))
await expectErr('a seller cannot claim for another seller\'s shop', 'VBX_NOT_YOURS', () => act('usr_s2', 'seller', (tx: Tx) => tx`select voxbazaar.claim_bazaar_booth('bzd_main1', 'shp_s1')`))
await expectErr('a pending shop cannot claim', 'VBX_SHOP_NOT_APPROVED', () => claim('pend', 'bzd_main1'))
await expectErr('a disabled member cannot claim', 'VBX_ACTOR_NOT_AUTHORIZED', () => claim('off', 'bzd_main1'))
await expectErr('unknown Bazaar Day is refused', 'VBX_EVENT_NOT_FOUND', () => claim('s1', 'bzd_nope1'))
await act(STAFF, 'staff', evIns('bzd_late1', { claim_closes_at: new Date(Date.now() - 3600e3).toISOString() })); await publish('bzd_late1')
await expectErr('claiming after claim_closes_at is refused', 'VBX_CLAIM_CLOSED', () => claim('s1', 'bzd_late1'))
await expectErr('vb_app cannot insert a booth directly', 'permission denied', () => act('usr_s1', 'seller', (tx: Tx) => tx`insert into voxbazaar.event_booths (event_id, shop_id) values ('bzd_main1', 'shp_s1')`))
await expectErr('vb_app cannot update a booth directly', 'permission denied', () => act('usr_s1', 'seller', (tx: Tx) => tx`update voxbazaar.event_booths set status = 'withdrawn'`))

// ---------- claim, withdraw, claim again (same row) ----------
await expectOk('approved seller claims a booth', async () => { const [r] = await claim('s1', 'bzd_main1'); if (r.r !== 'claimed') throw new Error(JSON.stringify(r)) })
await expectErr('claiming twice is refused', 'VBX_ALREADY_CLAIMED', () => claim('s1', 'bzd_main1'))
const [firstClaim] = await su<ClaimedAtRow[]>`select claimed_at from voxbazaar.event_booths where event_id = 'bzd_main1' and shop_id = 'shp_s1'`
await expectErr('another seller cannot withdraw it', 'VBX_NOT_YOURS', () => act('usr_s2', 'seller', (tx: Tx) => tx`select voxbazaar.withdraw_bazaar_booth('bzd_main1', 'shp_s1')`))
await expectOk('seller withdraws', async () => { const [r] = await withdraw('s1', 'bzd_main1'); if (r.r !== 'withdrawn') throw new Error(JSON.stringify(r)) })
await expectErr('withdrawing twice is refused', 'VBX_NOT_CLAIMED', () => withdraw('s1', 'bzd_main1'))
await Bun.sleep(20)
await expectOk('claiming again after withdraw reuses the same row', () => claim('s1', 'bzd_main1'))
{ const rows = await su<BoothStateRow[]>`select status, claimed_at from voxbazaar.event_booths where event_id = 'bzd_main1' and shop_id = 'shp_s1'`
  check('one row per (event, shop), status claimed, claimed_at renewed', rows.length === 1 && rows[0].status === 'claimed' && rows[0].claimed_at > firstClaim.claimed_at, rows) }
{ const h = await hist('event_booth_status_history', "event_id = $1 and shop_id = $2", ['bzd_main1', 'shp_s1'])
  check('booth history: claimed, withdrawn, claimed, each by the seller', JSON.stringify(h.map(r => [r.from_status, r.to_status, r.actor, r.actor_type])) ===
    JSON.stringify([[null, 'claimed', 'usr_s1', 'seller'], ['claimed', 'withdrawn', 'usr_s1', 'seller'], ['withdrawn', 'claimed', 'usr_s1', 'seller']]), h) }
{ const h = await hist('bazaar_event_status_history', 'event_id = $1', ['bzd_main1'])
  check('event history: draft, published by staff', JSON.stringify(h.map(r => [r.from_status, r.to_status, r.actor_type])) === JSON.stringify([[null, 'draft', 'staff'], ['draft', 'published', 'staff']]), h) }

// ---------- quota ----------
await expectOk('two more sellers claim: capacity 3 reached', async () => { await claim('s2', 'bzd_main1'); await claim('s3', 'bzd_main1') })
await expectErr('the fourth claim is refused (quota)', 'VBX_CAPACITY_REACHED', () => claim('s4', 'bzd_main1'))
check('claimed booths = capacity = 3', (await claimedCount('bzd_main1')) === 3)
await expectErr('capacity cannot drop below the claimed booths', 'VBX_CAPACITY_BELOW_CLAIMED', () => act(STAFF, 'staff', (tx: Tx) => tx`update voxbazaar.bazaar_events set capacity = 2 where id = 'bzd_main1'`))
await expectOk('a withdrawal frees a place for another seller', async () => { await withdraw('s3', 'bzd_main1'); await claim('s4', 'bzd_main1') })
await expectOk('capacity can be raised, and a new seller then claims', async () => {
  await act(STAFF, 'staff', (tx: Tx) => tx`update voxbazaar.bazaar_events set capacity = 4 where id = 'bzd_main1'`); await claim('s5', 'bzd_main1') })
{ const own = await act('usr_s3', 'seller', (tx: Tx) => tx<BoothRow[]>`select shop_id, status from voxbazaar.event_booths where event_id = 'bzd_main1'`)
  const anon = await act(null, null, (tx: Tx) => tx<BoothRow[]>`select shop_id, status from voxbazaar.event_booths where event_id = 'bzd_main1'`)
  check('RLS: everyone sees claimed booths; a seller also sees their own withdrawn row; nobody sees another seller\'s withdrawn row',
    anon.length === 4 && anon.every(r => r.status === 'claimed') && own.length === 5 && own.some(r => r.shop_id === 'shp_s3' && r.status === 'withdrawn'), { own: own.length, anon: anon.length }) }
{ const r = await act('usr_s1', 'seller', (tx: Tx) => tx<OneRow[]>`select 1 as one from voxbazaar.event_booth_status_history`)
  const st = await act(STAFF, 'staff', (tx: Tx) => tx<OneRow[]>`select 1 as one from voxbazaar.event_booth_status_history`)
  check('booth history is visible to staff only (RLS)', r.length === 0 && st.length > 0, { seller: r.length, staff: st.length }) }

// ---------- withdraw rules ----------
await su.begin(async (tx: Tx) => {   // a Bazaar Day that has already started, with one booth (written as staff / seller actors)
  await tx`select set_config('vbx.actor', ${STAFF}, true)`; await tx`select set_config('vbx.actor_type', 'staff', true)`
  await tx`insert into voxbazaar.bazaar_events (id, slug, name, starts_at, ends_at, time_zone, capacity, claim_closes_at)
    values ('bzd_past1', 'day-past1', 'Past', now() - interval '2 hours', now() + interval '2 hours', 'America/New_York', 2, now() - interval '3 hours')`
  await tx`update voxbazaar.bazaar_events set status = 'published' where id = 'bzd_past1'`
  await tx`select set_config('vbx.actor', 'usr_s1', true)`; await tx`select set_config('vbx.actor_type', 'seller', true)`
  await tx`insert into voxbazaar.event_booths (event_id, shop_id) values ('bzd_past1', 'shp_s1')`
})
await expectErr('withdrawing after the Bazaar Day started is refused', 'VBX_EVENT_STARTED', () => withdraw('s1', 'bzd_past1'))
await act(STAFF, 'staff', evIns('bzd_canc1')); await publish('bzd_canc1'); await claim('s6', 'bzd_canc1')
await expectOk('staff cancels a Bazaar Day', () => act(STAFF, 'staff', (tx: Tx) => tx`update voxbazaar.bazaar_events set status = 'cancelled' where id = 'bzd_canc1'`))
await expectErr('claiming a cancelled Bazaar Day is refused', 'VBX_EVENT_NOT_PUBLISHED', () => claim('s7', 'bzd_canc1'))
await expectErr('withdrawing from a cancelled Bazaar Day is refused', 'VBX_EVENT_NOT_PUBLISHED', () => withdraw('s6', 'bzd_canc1'))
await expectErr('a cancelled Bazaar Day is terminal', 'VBX_EVENT_NOT_EDITABLE', () => act(STAFF, 'staff', (tx: Tx) => tx`update voxbazaar.bazaar_events set name = 'Back again' where id = 'bzd_canc1'`))

// ---------- concurrency ----------
// (1) Deterministic: the last place. Session A claims and holds its transaction open (so it holds the event row lock); session B's
// claim must be BLOCKED on that lock, and once A commits, B must be refused.
await act(STAFF, 'staff', evIns('bzd_race1', { capacity: 1 })); await publish('bzd_race1')
{
  let release!: () => void; const gate = new Promise<void>(r => (release = r))
  let aClaimed = false
  const first = act('usr_s1', 'seller', async (tx: Tx) => { await tx`select voxbazaar.claim_bazaar_booth('bzd_race1', 'shp_s1')`; aClaimed = true; await gate }, A)
  while (!aClaimed) await Bun.sleep(20)
  const second = claim('s2', 'bzd_race1', B).then(() => 'claimed', (e: unknown) => String(dbError(e).message))
  let blocked = false
  for (let i = 0; i < 100 && !blocked; i++) {
    await Bun.sleep(30)
    const w = await su<CountRow[]>`select count(*)::int as n from pg_stat_activity where wait_event_type in ('Lock') and query like '%claim_bazaar_booth%' and datname = current_database() and pid <> pg_backend_pid()`
    blocked = w[0].n > 0
  }
  check('concurrent claim for the last place: second session is blocked on the event row lock while the first is uncommitted', blocked)
  release(); await first; const r2 = await second
  check('...then the second claim is refused with VBX_CAPACITY_REACHED', r2.includes('VBX_CAPACITY_REACHED'), r2)
  check('...and exactly one booth is claimed', (await claimedCount('bzd_race1')) === 1)
}
// (2) Stress: 9 sellers on 9 connections claim at once, capacity 3, five rounds. Never more than 3 claimed; exactly 3 succeed.
{
  const pool = sellers.map(() => app())
  let worst = 0, allExact = true, detail: unknown[] = []
  for (let round = 0; round < 5; round++) {
    const id = 'bzd_str' + round + '0'
    await act(STAFF, 'staff', evIns(id, { capacity: 3 })); await publish(id)
    const res = await Promise.allSettled(sellers.map((s, i) => claim(s, id, pool[i])))
    const okN = res.filter(r => r.status === 'fulfilled').length
    const refused = res.filter(r => r.status === 'rejected' && String(dbError(r.reason).message).includes('VBX_CAPACITY_REACHED')).length
    const n = await claimedCount(id)
    worst = Math.max(worst, n); if (okN !== 3 || refused !== 6 || n !== 3) allExact = false
    detail.push({ round, succeeded: okN, refused, claimed: n })
  }
  check('stress: 9 simultaneous claims x5 rounds, capacity 3: always exactly 3 claimed, 6 refused, never above 3', allExact && worst === 3, detail)
  console.log('stress detail ' + JSON.stringify(detail))
  // (3) The same shop twice at once: one claim, one VBX_ALREADY_CLAIMED, one row.
  await act(STAFF, 'staff', evIns('bzd_twice', { capacity: 5 })); await publish('bzd_twice')
  const dup = await Promise.allSettled([claim('s1', 'bzd_twice', pool[0]), claim('s1', 'bzd_twice', pool[1])])
  const msgs = dup.map(r => r.status === 'fulfilled' ? 'ok' : String(dbError(r.reason).message))
  check('the same shop claiming twice at once: one succeeds, the other gets VBX_ALREADY_CLAIMED, one row', msgs.filter(m => m === 'ok').length === 1 &&
    msgs.some(m => m.includes('VBX_ALREADY_CLAIMED')) && (await claimedCount('bzd_twice')) === 1, msgs)
  await Promise.all(pool.map(p => p.close()))
}

// ---------- privileges and RLS flags ----------
{ const [p] = await su<PrivilegeRow[]>`select
    (select count(*)::int from pg_proc f join pg_namespace n on n.oid = f.pronamespace where n.nspname = 'voxbazaar' and has_function_privilege('public', f.oid, 'EXECUTE')) as public_execute,
    (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'voxbazaar' and c.relname in ('bazaar_events','bazaar_event_status_history','event_booths','event_booth_status_history')
       and c.relrowsecurity and not c.relforcerowsecurity) as rls_on,
    (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'voxbazaar' and c.relname in ('bazaar_events','bazaar_event_status_history','event_booths','event_booth_status_history')
       and (has_table_privilege('vb_mailer', c.oid, 'SELECT') or has_table_privilege('anon', c.oid, 'SELECT') or has_table_privilege('authenticated', c.oid, 'SELECT'))) as others_read,
    (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'voxbazaar' and c.relname in ('bazaar_events','bazaar_event_status_history','event_booths','event_booth_status_history')
       and has_table_privilege('vb_app', c.oid, 'DELETE')) as app_delete,
    (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'voxbazaar' and c.relname in ('event_booths','event_booth_status_history','bazaar_event_status_history')
       and (has_table_privilege('vb_app', c.oid, 'INSERT') or has_table_privilege('vb_app', c.oid, 'UPDATE'))) as app_write_booths_history,
    (select count(*)::int from pg_policy where polrelid::regclass::text like 'voxbazaar.%' and polroles <> array[(select oid from pg_roles where rolname = 'vb_app')]) as policies_not_vb_app_only,
    (select count(*)::int from pg_proc f join pg_namespace n on n.oid = f.pronamespace where n.nspname = 'voxbazaar' and f.proname in ('claim_bazaar_booth','withdraw_bazaar_booth')
       and f.prosecdef and has_function_privilege('vb_app', f.oid, 'EXECUTE')) as claim_fns`
  check('no PUBLIC EXECUTE on any voxbazaar function; RLS on (not forced) for the 4 tables; no access for vb_mailer/anon/authenticated; vb_app has no DELETE, and no INSERT/UPDATE on booths or history; every policy is vb_app-only; claim and withdraw are SECURITY DEFINER and executable by vb_app',
    p.public_execute === 0 && p.rls_on === 4 && p.others_read === 0 && p.app_delete === 0 && p.app_write_booths_history === 0 && p.policies_not_vb_app_only === 0 && p.claim_fns === 2, p) }

console.log(`RESULT ${failed ? 'FAIL' : 'PASS'} passed=${passed} failed=${failed}`)
await Promise.all([A.close(), B.close(), su.close()])
process.exit(failed ? 1 : 0)
