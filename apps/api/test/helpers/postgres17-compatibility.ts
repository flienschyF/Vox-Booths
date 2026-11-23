// PG17-only checks. All clients/databases come from the native-enrolled disposable harness.
import assert from 'node:assert/strict'
import type { SQL } from 'bun'
import { executeMigrations, digest, type Migration } from '../../db/migration-plan'
import { migrationDriver } from '../../db/migration-driver'
type Check=(name:string,fn:()=>Promise<void>)=>Promise<boolean>
export async function pg17CompatibilityChecks(c:{
  admin:SQL;owner:SQL;app:SQL;migrator:SQL;database:string;shadowPassword:string;migrations:Migration[];check:Check
  connect(role:'runtime'|'migration'|'shadow'|'admin',database?:string):SQL
  verifyCluster():Promise<void>
}) {
  const {check,owner,app}=c
  await check('PG17: actual server major, transaction_timeout and private-schema MAINTAIN ACLs',async()=>{
    const [version]=await app`select current_setting('server_version_num')::int as n,current_setting('transaction_timeout') as timeout`
    assert(version.n>=170000&&version.n<180000);assert.equal(version.timeout,'0')
    const grants=await owner`select c.relname,has_table_privilege('vb_app',c.oid,'MAINTAIN') as maintain from pg_class c
      join pg_namespace n on n.oid=c.relnamespace where n.nspname='voxbazaar' and c.relkind='r'`
    assert(grants.length>0);for(const r of grants)assert.equal(r.maintain,false,r.relname)
    const [roles]=await owner`select pg_has_role('vb_app','pg_maintain','MEMBER') as app,pg_has_role('vb_migrator','pg_maintain','MEMBER') as migrator`
    assert.equal(roles.app,false);assert.equal(roles.migrator,false)
  })
  await check('PG17: bounded transaction timeout aborts writes and releases its session advisory lock',async()=>{
    const timed=c.connect('runtime'),session=await timed.reserve()
    let backend=0,failed=false
    try {
      const [r]=await session`select pg_backend_pid() as pid,pg_advisory_lock(198616,3017)`;backend=r.pid
      try {await session.begin(async tx=>{
        await tx.unsafe("set local transaction_timeout='100ms'")
        await tx`insert into audit_log(actor,action) values('pg17-timeout','Must roll back')`
        await tx`select pg_sleep(0.5)`
      })} catch {failed=true}
      assert.equal(failed,true)
      // The write must never be visible: checked at once. The terminated backend leaves pg_stat_activity, and its session
      // advisory lock is released, only when its process has exited, which can lag the client's error on Windows. Both are
      // polled together, bounded to 5 s; the check still fails if either has not happened by then.
      const [state]=await owner`select exists(select 1 from voxbazaar.audit_log where actor='pg17-timeout') as row_committed`
      assert.equal(state.row_committed,false,'timed-out write was committed')
      const lockSession=await app.reserve()
      try {
        let alive=true,acquired=false
        for(const deadline=Date.now()+5000;;){
          alive=(await owner`select exists(select 1 from pg_stat_activity where pid=${backend}) as alive`)[0].alive
          if(!alive)acquired=(await lockSession`select pg_try_advisory_lock(198616,3017) as acquired`)[0].acquired
          if(acquired||Date.now()>=deadline)break
          await Bun.sleep(50)
        }
        assert.equal(alive,false,'timed-out backend still present after 5 s')
        assert.equal(acquired,true,'session advisory lock not released within 5 s')
        await lockSession`select pg_advisory_unlock(198616,3017)`
      } finally {lockSession.release()}
    } finally {session.release();await timed.close({timeout:2})}
    assert.equal((await app`select current_setting('transaction_timeout') as value`)[0].value,'0')
  })
  await check('PG17: statement timeout cancels a query without destroying a healthy session',async()=>{
    const client=c.connect('runtime')
    try {
      await assert.rejects(()=>client.begin(async tx=>{
        await tx.unsafe("set local transaction_timeout='5s'; set local statement_timeout='50ms'")
        await tx`select pg_sleep(0.2)`
      }),(e:any)=>e.errno==='57014')
      assert.equal((await client`select 1 as n`)[0].n,1)
    }finally{await client.close({timeout:2})}
  })
  await check('PG17: temporary shadowing positive control and configured pg_temp LAST protection',async()=>{
    assert(c.shadowPassword.length>=32)
    await owner.unsafe("CREATE ROLE vb_pg17_shadow LOGIN NOINHERIT NOCREATEROLE NOCREATEDB NOSUPERUSER PASSWORD '"+c.shadowPassword.replace(/'/g,"''")+"'")
    assert.match(c.database,/^vb_pg17_disposable_[a-f0-9]{12}$/)
    await owner.unsafe('GRANT TEMPORARY ON DATABASE "'+c.database+'" TO vb_pg17_shadow')
    await owner.unsafe('GRANT USAGE ON SCHEMA voxbazaar TO vb_pg17_shadow')
    await owner.unsafe('GRANT SELECT ON voxbazaar.users TO vb_pg17_shadow')
    const probe=c.connect('shadow')
    try {
      await probe.unsafe('SET search_path=pg_catalog,voxbazaar,pg_temp; CREATE TEMP TABLE users(id text)')
      const [r]=await probe`select 'users'::regclass::oid='voxbazaar.users'::regclass::oid as private_table`;assert.equal(r.private_table,true)
      await probe.unsafe('SET search_path=pg_catalog,voxbazaar')
      const [bad]=await probe`select 'users'::regclass::oid='pg_temp.users'::regclass::oid as shadow`;assert.equal(bad.shadow,true)
      await probe.unsafe('SET search_path=pg_catalog,voxbazaar,pg_temp')
      assert.equal((await probe`select 'users'::regclass::oid='voxbazaar.users'::regclass::oid as private_table`)[0].private_table,true)
      assert.equal((await owner`select has_database_privilege('vb_app',current_database(),'TEMP') as allowed`)[0].allowed,false)
    }finally{await probe.close({timeout:2})}
  })
  await check('PG17: migration transaction timeout rolls back DDL/history, releases lock and permits reviewed retry',async()=>{
    await c.verifyCluster()
    const database=c.database+'_timeout'
    assert.match(database,/^vb_pg17_disposable_[a-f0-9]{12}_timeout$/)
    await c.admin.unsafe('CREATE DATABASE "'+database+'"')
    const admin=c.connect('admin',database),migrator=c.connect('migration',database)
    let timed:SQL|undefined,retry:SQL|undefined
    try {
      await admin.unsafe('CREATE SCHEMA voxbazaar AUTHORIZATION vb_owner')
      await admin.unsafe('REVOKE ALL ON SCHEMA voxbazaar FROM PUBLIC')
      await admin.unsafe('REVOKE TEMPORARY ON DATABASE "'+database+'" FROM PUBLIC')
      await executeMigrations(migrationDriver(migrator),c.migrations)
      await admin.unsafe("ALTER ROLE vb_migrator SET transaction_timeout='150ms'")
      timed=c.connect('migration',database)
      const sql='CREATE TABLE voxbazaar.pg17_timeout_probe(id integer); SELECT pg_sleep(0.5);'
      const probe:Migration={id:'0008',name:'0008_isolated_timeout_probe.sql',sql,sha256:digest(sql)}
      await assert.rejects(()=>executeMigrations(migrationDriver(timed!),[...c.migrations,probe]))
      const [state]=await admin`select to_regclass('voxbazaar.pg17_timeout_probe') as table_name,
        (select count(*)::int from voxbazaar.schema_migrations) as receipts`
      assert.equal(state.table_name,null);assert.equal(state.receipts,7)
      await admin.unsafe('ALTER ROLE vb_migrator RESET transaction_timeout')
      retry=c.connect('migration',database)
      assert.deepEqual(await executeMigrations(migrationDriver(retry),[...c.migrations,probe]),[probe.name])
      assert.equal((await admin`select count(*)::int as n from voxbazaar.schema_migrations`)[0].n,8)
      assert.deepEqual(await executeMigrations(migrationDriver(retry),[...c.migrations,probe]),[])
    }finally{
      await admin.unsafe('ALTER ROLE vb_migrator RESET transaction_timeout')
      await Promise.allSettled([admin,migrator,timed,retry].filter(Boolean).map(client=>client!.close({timeout:2})))
    }
  })
}
