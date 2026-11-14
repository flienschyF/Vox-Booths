// Explicit disposable PostgreSQL17 test. Never imported by the API or the default offline suite.
import { SQL } from 'bun';
import { readFileSync, writeFileSync, mkdirSync, openSync, closeSync, realpathSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir, homedir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { spawnSync, execFileSync } from 'node:child_process';
import { createServer } from 'node:net';
import assert from 'node:assert/strict';
import { loadMigrations, executeMigrations, assertMigrationPolicy } from '../db/migration-plan';
import { migrationDriver } from '../db/migration-driver';
import { verifyMaterialization } from '../../../scripts/security/materialize-sql-proposals.mjs';
if (!process.argv.includes('--run-local'))
    throw Error('EXPLICIT_RUN_LOCAL_REQUIRED');
const onlyM20 = process.argv.includes('--only-m20');
const root = resolve(import.meta.dir, '../../..'), run = randomUUID(), out = join(tmpdir(), 'vb-independent-mailer-expiry-' + run), data = join(out, 'cluster'), bin = join(homedir(), 'AppData/Local/VoxBazaar/tools/postgresql-17.11-5/pgsql/bin'), sha = (b: Buffer) => createHash('sha256').update(b).digest('hex'), env = Object.fromEntries(['SystemRoot', 'WINDIR', 'PATH', 'PATHEXT', 'TEMP', 'TMP', 'COMSPEC', 'LOCALAPPDATA', 'USERPROFILE'].filter(k => process.env[k]).map(k => [k, process.env[k]!]));
Object.assign(env, { PAYMENT_SAFETY_ENABLED: 'false', PAYMENT_MONITOR_ENABLED: 'false', CONNECT_ONBOARDING_SAFETY_ENABLED: 'false' });
mkdirSync(out);
let started = false, db: SQL, mailer: SQL, second: SQL, app: SQL, port = 0, setupError: string | undefined;
const cases: any[] = [], diagnostics: any[] = [], receipts: any[] = [];
const command = (name: string, args: string[]) => { const fd = openSync(join(out, name + '.log'), 'w'); try {
    const r = spawnSync(join(bin, name + '.exe'), args, { env, windowsHide: true, stdio: ['ignore', fd, fd], timeout: 120000 });
    assert.equal(r.status, 0, name + ' failed');
}
finally {
    closeSync(fd);
} };
const wait = async (fn: () => Promise<boolean>, label: string) => { const end = Date.now() + 2500; while (Date.now() < end) {
    if (await fn())
        return;
    await new Promise(r => setTimeout(r, 10));
} throw Error('WAIT_TIMEOUT ' + label); };
const test = async (id: string, fn: () => Promise<any>) => { if (onlyM20 && !id.startsWith('M20-')) return; try {
    const observation = await fn();
    cases.push({ id, status: 'PASS', ...(observation ? { observation } : {}) });
}
catch (e: any) {
    cases.push({ id, status: 'FAIL', error: String(e.message).split('\n')[0].slice(0, 180), code: e.errno || e.code || e.name });
} console.log(cases.at(-1)?.status + ' ' + id); };
const state = (e: any) => e.errno || e.code;
try {
    verifyMaterialization(root);
    for (const dir of [root, join(root, 'apps/api')])
        assert(!existsSync(join(dir, '.env')), 'ENV_FILE_REFUSED');
    const release = JSON.parse(readFileSync(join(root, 'apps/api/db/pg17-release.json'), 'utf8'));
    for (const [f, h] of Object.entries(release.files))
        assert.equal(sha(readFileSync(join(bin, f))), h, 'PG_BINARY_HASH');
    port = await new Promise<number>((done, fail) => { const s = createServer(); s.once('error', fail); s.listen(0, '127.0.0.1', () => { const p = (s.address() as any).port; s.close(e => e ? fail(e) : done(p)); }); });
    assert(![3100, 4100, 55481].includes(port), 'DEMO_PORT_REFUSED');
    command('initdb', ['-D', data, '-U', 'mvp_fixture_admin', '--auth=trust', '--encoding=UTF8', '--no-locale']);
    writeFileSync(join(data, 'pg_hba.conf'), 'host all all 127.0.0.1/32 trust\n');
    command('pg_ctl', ['-D', data, '-l', join(out, 'postgres.log'), '-o', '-h 127.0.0.1 -p ' + port + ' -c log_parameter_max_length_on_error=0 -c log_min_error_statement=panic', '-w', 'start']);
    started = true;
    const pid = readFileSync(join(data, 'postmaster.pid'), 'utf8').split(/\r?\n/);
    assert.equal(realpathSync(pid[1]), realpathSync(data));
    assert.equal(Number(pid[3]), port);
    const url = (user: string) => 'postgres://' + user + '@127.0.0.1:' + port + '/postgres', connection = { search_path: 'pg_catalog,voxbazaar,pg_temp', statement_timeout: '3000', lock_timeout: '3000' };
    db = new SQL(url('mvp_fixture_admin'), { max: 1, connection });
    const [i] = await db `select current_user,current_setting('data_directory') as directory,inet_server_port() as port,version() as version`;
    assert.equal(i.current_user, 'mvp_fixture_admin');
    assert.equal(realpathSync(i.directory), realpathSync(data));
    assert.equal(Number(i.port), port);
    assert.match(i.version, /PostgreSQL 17/);
    await db.unsafe(readFileSync(join(root, 'apps/api/db/bootstrap/roles.sql'), 'utf8'));
    await db.unsafe('REVOKE TEMPORARY ON DATABASE postgres FROM PUBLIC');
    const migrator = new SQL(url('vb_migrator'), { max: 1 }), migrations = await loadMigrations();
    assert.equal(migrations.length, 7);
    const proposal = join(root, 'docs/database/proposals/auth'), pins = JSON.parse(readFileSync(join(proposal, 'executor/candidates.json'), 'utf8')), base = pathToFileURL(join(proposal, 'executor') + '/');
    for (const p of pins) {
        const bytes = readFileSync(new URL(p.draft, base));
        assert.equal(sha(bytes), p.sha256);
        assertMigrationPolicy(p.name, bytes.toString());
        migrations.push({ ...p, sql: bytes.toString() });
        receipts.push({ id: p.id, sha256: p.sha256 });
    }
    try {
        await executeMigrations(migrationDriver(migrator), migrations.filter(x => x.id <= '0007'));
        await db.unsafe('CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto WITH SCHEMA extensions; GRANT USAGE ON SCHEMA extensions TO vb_owner; GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA extensions TO vb_owner; CREATE ROLE vb_mailer LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS');
        const password = await Bun.password.hash('SyntheticFixtureOnly1!', { algorithm: 'argon2id' });
        await db `insert into users(id,email,password_hash,full_name,role,staff_role) values('fixture_super','super@synthetic.example.test',${password},'Synthetic staff','admin','super_admin')`;
        await executeMigrations(migrationDriver(migrator), migrations.filter(x => x.id <= '0009'));
        await db.unsafe("INSERT INTO staff_mfa(user_id,secret,secret_issued_at,confirmed_at) VALUES('fixture_super',extensions.gen_random_bytes(20),clock_timestamp(),clock_timestamp())");
        await executeMigrations(migrationDriver(migrator), migrations.filter(x => x.id <= '0010'));
        await db.close();
        db = new SQL(url('mvp_fixture_admin'), { max: 3, connection });
        mailer = new SQL(url('vb_mailer'), { max: 2, connection });
        second = new SQL(url('vb_mailer'), { max: 1, connection });
        app = new SQL(url('vb_app'), { max: 1, connection });
        let n = 0;
        const clear = async () => db `update mail_outbox set dead_at=clock_timestamp(),payload='{}',claim_hash=null where sent_at is null and dead_at is null`, queue = async () => { await clear(); const id = 'mail_user_' + (++n), email = 'mail' + n + '@synthetic.example.test'; await db `insert into users(id,email,password_hash,full_name) values(${id},${email},${password},'Synthetic mail user')`; await db `select request_password_reset(${email})`; const [r] = await db `select id from mail_outbox where to_email=${email} order by id desc limit 1`; return r.id; }, claim = async () => { const [r] = await mailer `select * from claim_outbox(1)`; assert(r?.claim_token); return r; }, expire = async (id: any, interval = '6 minutes') => db `update mail_outbox set claimed_at=clock_timestamp()-${interval}::interval where id=${id}`, row = async (id: any) => (await db `select sent_at,dead_at,claimed_at,claim_hash,attempts,last_error,payload from mail_outbox where id=${id}`)[0], ack = async (id: any, token: string) => (await mailer `select complete_outbox(${id},${token}) as accepted`)[0].accepted;
        await test('M01-active-and-duplicate-ack', async () => { const id = await queue(), a = await claim(); assert.equal(a.id, id); assert.equal(await ack(id, a.claim_token), true); assert.equal(await ack(id, a.claim_token), false); const r = await row(id); assert(r.sent_at); assert.deepEqual(r.payload, {}); assert.equal(r.claim_hash, null); });
        await test('M02-expired-unreclaimed-completion-rejected', async () => { const id = await queue(), a = await claim(); await expire(id); const before = await row(id); assert.equal(await ack(id, a.claim_token), false); assert.deepEqual(await row(id), before); });
        await test('M03-expired-unreclaimed-failure-rejected', async () => { const id = await queue(), a = await claim(); await expire(id); const before = await row(id); await mailer `select fail_outbox(${id},${a.claim_token},'sanitized provider timeout')`; assert.deepEqual(await row(id), before); });
        await test('M04-reclaimed-generation-fences-old-callbacks', async () => { const id = await queue(), a = await claim(); await expire(id); const b = await claim(); assert.notEqual(a.claim_token, b.claim_token); const before = await row(id); assert.equal(await ack(id, a.claim_token), false); await mailer `select fail_outbox(${id},${a.claim_token},'sanitized stale failure')`; assert.deepEqual(await row(id), before); assert.equal(await ack(id, b.claim_token), true); });
        await test('M05-simultaneous-duplicate-acks-one-transition', async () => { const id = await queue(), a = await claim(); const r = await Promise.all([mailer `select complete_outbox(${id},${a.claim_token}) as ok`, second `select complete_outbox(${id},${a.claim_token}) as ok`]); assert.deepEqual(r.map(x => x[0].ok).sort(), [false, true]); });
        await test('M06-concurrent-reclaim-one-current-claim', async () => { const id = await queue(), a = await claim(); await expire(id); const r = await Promise.all([mailer `select * from claim_outbox(1)`, second `select * from claim_outbox(1)`]); assert.equal(r.flat().filter(x => x.id === id).length, 1); assert.equal(await ack(id, a.claim_token), false); });
        const waitRace = async (kind: 'complete' | 'fail') => { const id = await queue(), a = await claim(); await expire(id, '4 minutes 59 seconds'); let held!: () => void, release!: () => void; const ready = new Promise<void>(r => held = r), gate = new Promise<void>(r => release = r), holder = db.begin(async (tx) => { await tx `select id from mail_outbox where id=${id} for update`; held(); await gate; }); await ready; const [pid] = await second `select pg_backend_pid() as pid`; const pending = kind === 'complete' ? second `select complete_outbox(${id},${a.claim_token}) as ok` : second `select fail_outbox(${id},${a.claim_token},'sanitized delayed failure')`; pending.execute(); try {
            await wait(async () => Boolean((await db `select wait_event_type='Lock' as waiting from pg_stat_activity where pid=${pid.pid}`)[0]?.waiting), 'callback row lock');
            await wait(async () => Boolean((await db `select claimed_at <= clock_timestamp()-interval '5 minutes' as expired from mail_outbox where id=${id}`)[0]?.expired), 'database expiry');
            const before = await row(id);
            release();
            await holder;
            const result = await pending;
            if (kind === 'complete')
                assert.equal(result[0].ok, false);
            assert.deepEqual(await row(id), before);
        }
        finally {
            release();
            await holder;
            await pending;
        } };
        await test('M07-completion-checks-clock-after-lock-wait', async () => waitRace('complete'));
        await test('M08-failure-checks-clock-after-lock-wait', async () => waitRace('fail'));
        await test('M09-lease-boundaries', async () => { for (const [age, allowed] of [['4 minutes 50 seconds', true], ['5 minutes', false], ['5 minutes 10 seconds', false]] as const) {
            const id = await queue(), a = await claim();
            await expire(id, age);
            assert.equal(await ack(id, a.claim_token), allowed);
        } });
        await test('M10-transaction-start-time-cannot-extend-lease', async () => { const id = await queue(), a = await claim(); await second.begin(async (tx) => { await tx `select now()`; await expire(id); assert.equal((await tx `select complete_outbox(${id},${a.claim_token}) as ok`)[0].ok, false); }); });
        await test('M11-expired-fifth-attempt-dead-lettered-once', async () => { const id = await queue(), a = await claim(); await db `update mail_outbox set attempts=5 where id=${id}`; await expire(id); assert.equal((await mailer `select * from claim_outbox(1)`).length, 0); const r = await row(id); assert(r.dead_at); assert.equal(r.sent_at, null); assert.equal(r.attempts, 5); assert.equal(r.claim_hash, null); assert.deepEqual(r.payload, {}); assert.match(r.last_error, /uncertain/); const count = async () => (await db `select count(*)::int as n from audit_log where action=${'Mail final lease expired; delivery outcome uncertain (mail ' + id + ')'}`)[0].n; assert.equal(await count(), 1); await mailer `select * from claim_outbox(1)`; assert.equal(await count(), 1); assert.equal(await ack(id, a.claim_token), false); });
        await test('M12-live-fifth-attempt-is-not-prematurely-dead', async () => { const id = await queue(), a = await claim(); await db `update mail_outbox set attempts=5 where id=${id}`; assert.equal((await mailer `select * from claim_outbox(1)`).length, 0); assert.equal((await row(id)).dead_at, null); assert.equal(await ack(id, a.claim_token), true); });
        await test('M13-five-failures-bound-retries', async () => { const id = await queue(); for (let attempt = 1; attempt <= 5; attempt++) {
            const a = await claim();
            assert.equal((await row(id)).attempts, attempt);
            await mailer `select fail_outbox(${id},${a.claim_token},'sanitized transient error')`;
        } assert((await row(id)).dead_at); assert.deepEqual((await row(id)).payload, {}); assert.equal((await mailer `select * from claim_outbox(1)`).length, 0); });
        await test('M14-synthetic-provider-ambiguity-keeps-mail-id', async () => { const id = await queue(), a = await claim(), accepted = new Map<string, number>(), calls: string[] = []; const provider = (key: string) => { calls.push(key); if (!accepted.has(key))
            accepted.set(key, 1); return { accepted: true }; }; provider(String(id)); await expire(id); assert.equal(await ack(id, a.claim_token), false); const b = await claim(); assert.equal(b.id, id); assert.equal(b.payload.token, a.payload.token); provider(String(b.id)); assert.equal(accepted.size, 1); assert.equal(calls.length, 2); assert.equal(await ack(id, b.claim_token), true); return { syntheticProviderOnly: true, providerAttempts: 2, providerUniqueEffects: 1, realProviderGuarantee: 'NOT RUN' }; });
        await test('M15-hour-expired-links-never-claimed', async () => { const id = await queue(); await db `update mail_outbox set created_at=clock_timestamp()-interval '61 minutes' where id=${id}`; assert.equal((await mailer `select * from claim_outbox(1)`).length, 0); assert((await row(id)).dead_at); assert.deepEqual((await row(id)).payload, {}); });
        await test('M16-grants-and-signatures-preserved', async () => { for (const signature of ['claim_outbox(integer)', 'complete_outbox(bigint,text)', 'fail_outbox(bigint,text,text)']) {
            const [r] = await db `select p.prosecdef as definer,pg_get_userbyid(p.proowner) as owner,p.proconfig as config,has_function_privilege('vb_mailer',p.oid,'EXECUTE') as mailer,has_function_privilege('vb_app',p.oid,'EXECUTE') as app from pg_proc p where p.oid=${'voxbazaar.' + signature}::regprocedure`;
            assert.equal(r.definer, true);
            assert.equal(r.owner, 'vb_owner');
            assert.equal(r.mailer, true);
            assert.equal(r.app, false);
            assert(r.config.includes('search_path=pg_catalog, voxbazaar, pg_temp'));
        } await assert.rejects(app `select * from mail_outbox`, (e: any) => state(e) === '42501'); await assert.rejects(mailer `select * from mail_outbox`, (e: any) => state(e) === '42501'); await assert.rejects(mailer `select request_password_reset('unknown@synthetic.example.test')`, (e: any) => state(e) === '42501'); });
        await test('M17-concurrent-final-attempt-cleanup-audits-once', async () => { const id = await queue(); await claim(); await db `update mail_outbox set attempts=5 where id=${id}`; await expire(id); await Promise.all([mailer `select * from claim_outbox(1)`, second `select * from claim_outbox(1)`]); assert((await row(id)).dead_at); assert.equal((await db `select count(*)::int as n from audit_log where action=${'Mail final lease expired; delivery outcome uncertain (mail ' + id + ')'}`)[0].n, 1); });
        await test('M18-sql-audit-does-not-disclose-secrets', async () => { const id = await queue(), a = await claim(); await db `update mail_outbox set attempts=5 where id=${id}`; await expire(id); await mailer `select * from claim_outbox(1)`; const rows = await db `select actor,action from audit_log`, text = JSON.stringify(rows); assert(!text.includes(a.payload.token)); assert(!text.includes(a.claim_token)); assert(!JSON.stringify((await row(id)).last_error).includes(a.payload.token)); return { scope: 'SQL audit and static terminal error only; production worker logging NOT RUN' }; });
        if (onlyM20) await queue();
        const victim = 'mail_user_' + n, [readable] = await app `select password_hash from users where id=${victim}`, [runtime] = await app `select * from issue_verified_login(${victim},${readable.password_hash})`;
        diagnostics.push({ id: 'RT01', status: runtime ? 'FAIL' : 'PASS', error: runtime ? 'RT01_READABLE_HASH_ATTESTATION_BYPASS' : undefined, scope: 'separate known authentication blocker; original backend R10 source untouched' });
        const bodies = await db `select p.proname,md5(p.prosrc) as md5 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='voxbazaar' and p.proname in ('claim_outbox','complete_outbox','fail_outbox') order by p.proname`;
        writeFileSync(join(out, 'function-bodies.json'), JSON.stringify(bodies, null, 2));
        await test('M19-function-integrity-receipts-match', async () => { for (const stage of ['0009', '0010', '0011']) {
            const baseline = readFileSync(join(proposal, 'privileges/baseline-' + stage + '.txt'), 'utf8');
            for (const b of bodies)
                assert(baseline.includes('function-meta voxbazaar.' + b.proname + '(') && baseline.split('\n').some(line => line.startsWith('function-meta voxbazaar.' + b.proname + '(') && line.endsWith('src-md5=' + b.md5)));
        } });
        await test('M20-reclaim-versus-acknowledgement-races', async () => {
            const trace: { schedule: string; iteration: number; accepted: boolean; reclaimedCount: number }[] = [];
            const raceAck = new SQL(url('vb_mailer'), { max: 1, connection });
            try {
                for (let i = 0; i < 4; i++) {
                    // Expired acknowledgement acquires the row first. SKIP LOCKED must not claim it yet.
                    const id = await queue(), a = await claim(); await expire(id);
                    const before = await row(id);
                    let release!: () => void, held!: () => void;
                    const ready = new Promise<void>(r => held = r), gate = new Promise<void>(r => release = r);
                    const holder = mailer.begin(async tx => {
                        assert.equal((await tx`select complete_outbox(${id},${a.claim_token}) as ok`)[0].ok, false, 'M20 expired acknowledgement rejected');
                        held(); await gate;
                    });
                    // Propagate a failed lock-holder query instead of hanging on readiness.
                    await Promise.race([ready, holder.then(() => { throw Error('M20 holder ended before barrier'); })]);
                    try {
                        const locked = await second`select * from claim_outbox(1)`;
                        assert.equal(locked.length, 0, 'M20 locked row must be skipped');
                        assert.deepEqual(await row(id), before, 'M20 rejected callback and skipped claim must not mutate state');
                    } finally { release(); await holder; }
                    const reclaimed = await second`select * from claim_outbox(1)`;
                    assert.equal(reclaimed.length, 1, 'M20 exactly one claim after acknowledgement releases lock');
                    assert.equal(reclaimed[0].id, id, 'M20 original mail identity');
                    assert.notEqual(reclaimed[0].claim_token, a.claim_token, 'M20 new claim generation');
                    assert.equal(await ack(id, a.claim_token), false, 'M20 old generation still fenced');
                    assert.equal(await ack(id, reclaimed[0].claim_token), true, 'M20 fresh generation completes');
                    trace.push({ schedule: 'ack-first', iteration: i, accepted: false, reclaimedCount: 1 });

                    // Reclamation wins the row first; stale acknowledgement must wait for its commit.
                    const next = await queue(), old = await claim(); await expire(next);
                    let unlock!: () => void, claimed!: () => void, current: any;
                    const acquired = new Promise<void>(r => claimed = r), commit = new Promise<void>(r => unlock = r);
                    const reclaimer = second.begin(async tx => {
                        const rows = await tx`select * from claim_outbox(1)`;
                        assert.equal(rows.length, 1, 'M20 exactly one concurrent reclaim');
                        current = rows[0]; claimed(); await commit;
                    });
                    await Promise.race([acquired, reclaimer.then(() => { throw Error('M20 reclaimer ended before barrier'); })]);
                    const [pid] = await raceAck`select pg_backend_pid() as pid`;
                    const pending = raceAck`select complete_outbox(${next},${old.claim_token}) as ok`;
                    pending.execute();
                    try {
                        await wait(async () => Boolean((await db`select wait_event_type='Lock' as waiting from pg_stat_activity where pid=${pid.pid}`)[0]?.waiting), 'M20 stale acknowledgement waiting on reclaim');
                    } finally { unlock(); await reclaimer; }
                    try {
                        assert.equal((await pending)[0].ok, false, 'M20 stale acknowledgement rejected after reclaim commit');
                        assert.equal(current.id, next, 'M20 reclaimed mail identity');
                        assert.notEqual(current.claim_token, old.claim_token, 'M20 reclaimed generation differs');
                        assert.equal(await ack(next, current.claim_token), true, 'M20 reclaimed generation completes');
                        trace.push({ schedule: 'reclaim-first', iteration: i, accepted: false, reclaimedCount: 1 });
                    } finally { await pending; }
                }
                const id = await queue(), a = await claim();
                const [accepted, reclaimed] = await Promise.all([mailer`select complete_outbox(${id},${a.claim_token}) as ok`, second`select * from claim_outbox(1)`]);
                assert.equal(accepted[0].ok, true, 'M20 active acknowledgement succeeds');
                assert.equal(reclaimed.length, 0, 'M20 active or completed mail cannot be reclaimed');
                return { trace, activeAcknowledgement: true, activeReclaimedCount: 0 };
            } finally { await raceAck.close(); }
        });
        assert.equal(cases.length, onlyM20 ? 1 : 20, 'MANDATORY_CASE_COUNT');
    }
    finally {
        await migrator.close();
    }
}
catch (e: any) {
    setupError = String(e.message).split('\n')[0];
    console.error('FIXTURE_ERROR ' + setupError);
}
finally {
    for (const sql of [app!, mailer!, second!, db!])
        if (sql)
            await sql.close();
    if (started) {
        const pid = readFileSync(join(data, 'postmaster.pid'), 'utf8').split(/\r?\n/);
        assert.equal(realpathSync(pid[1]), realpathSync(data));
        assert.equal(Number(pid[3]), port);
        command('pg_ctl', ['-D', data, '-m', 'fast', '-w', 'stop']);
    }
    const counts = { PASS: cases.filter(c => c.status === 'PASS').length, FAIL: cases.filter(c => c.status === 'FAIL').length, SKIP: 0, BLOCKED: setupError ? 1 : 0, 'NOT RUN': onlyM20 ? 21 : 2 }, result = { mode: onlyM20 ? 'M20-only; other 19 cases NOT RUN' : 'full mandatory suite', label: 'independent alternative; not Database Team Revision9 bytes', run, postgres: '17.11', cases, counts, diagnostics, setupError, candidates: receipts, clusterStopped: !existsSync(join(data, 'postmaster.pid')), realProviderCalls: 0, notRun: ['real provider delivery/idempotency and production worker logging', 'full API/browser/hosted acceptance'], evidence: out };
    writeFileSync(join(out, 'RESULTS.json'), JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result));
    process.exitCode = setupError || counts.FAIL ? 1 : 0;
}
