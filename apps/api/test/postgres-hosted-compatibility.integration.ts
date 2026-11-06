// Operator-only real PostgreSQL compatibility regression. Default invocation never connects.
// No seed/API/provider imports. Run only with separate approval on a fresh enrolled native cluster.
import { SQL } from 'bun'
import { readFileSync, writeFileSync, realpathSync, existsSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync, execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { assertLocalDatabaseWrite, verifyDisposableConnection, POSTGRES16_BIN, credentialDigest } from '../db/safety'
import { main as migrate } from '../db/migrate'
import { main as hostedPlan } from '../db/migrate-hosted'
import { loadMigrations, executeMigrations } from '../db/migration-plan'
import { migrationDriver } from '../db/migration-driver'
import { loadDatabaseConfig } from '../src/lib/database-config'
import { createDatabaseClient, databaseOptions } from '../src/lib/database-client'

type Result = { name: string; status: 'PASS' | 'FAIL' | 'RISK'; detail?: string }
async function main(args: string[]) {
  if (!args.length) { console.log('Offline default: explicit --run --control-file=<private file> required. No database connection.'); return }
  if (args.length !== 2 || args[0] !== '--run' || !args[1]?.startsWith('--control-file=')) throw new Error('Explicit private control file required')
  const controlFile = args[1].slice('--control-file='.length)
  const c = JSON.parse(readFileSync(controlFile,'utf8'))
  assert.equal(realpathSync(controlFile),realpathSync(join(c.root,'controller.json')))
  assert.equal(realpathSync(dirname(controlFile)),realpathSync(c.root))
  assert.equal(c.adminUser,'vb_compat_admin')
  assert.equal(c.bin.replace(/\\/g,'/'),POSTGRES16_BIN)
  assert.equal(c.host,'::1'); assert.equal(c.port,55432)
  const e=JSON.parse(readFileSync(join(c.root,'environment.json'),'utf8'))
  const enrolled=assertLocalDatabaseWrite(e,'migration') // MUST precede constructing any SQL client.
  assert.equal(enrolled.systemIdentifier,c.systemIdentifier)
  assert.equal(realpathSync(enrolled.dataDirectory),realpathSync(c.data))
  assert.equal(enrolled.database,c.database); assert.equal(enrolled.pid,c.pid)
  for(const [role,key] of [['vb_app','appPassword'],['vb_migrator','migratorPassword']] as const) {
    const record=JSON.parse(readFileSync(e.DISPOSABLE_DATABASE_EVIDENCE,'utf8'))
    assert.equal(record.credentialHashes[role],credentialDigest(c[key]))
  }
  const secrets=[c.adminPassword,c.operatorPassword,c.appPassword,c.migratorPassword,c.shadowPassword]
  assert(secrets.every(s=>typeof s==='string' && s.length>=32))
  assert.equal(new Set(secrets).size,5)
  const redact=(v:unknown)=>secrets.reduce((s,p)=>s.split(p).join('[REDACTED]'),String(v))
    .replace(/postgres(?:ql)?:\/\/\S+/g,'[REDACTED_DATABASE_URL]')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,'[REDACTED_TOKEN]').slice(0,1200)
  const results: Result[]=[]
  const details: Record<string,unknown>={environment:{version:'16.15',database:c.database,host:'::1',port:55432,
    systemIdentifier:c.systemIdentifier,dataDirectory:c.data,pid:c.pid},hostedVerified:false,adminPolicyAccepted:false}
  let outgoingHttp=0
  const oldFetch=globalThis.fetch
  globalThis.fetch=(async()=>{outgoingHttp++;throw new Error('External HTTP disabled for local compatibility test')}) as unknown as typeof fetch
  const pools:SQL[]=[]
  const raw=(role:string,password:string,database=c.database)=>{
    const client=new SQL({hostname:'::1',port:55432,username:role,password,database,tls:false,max:1,connectionTimeout:5,idleTimeout:2})
    pools.push(client);return client
  }
  const literal=(v:string)=>"'" + v.replace(/'/g,"''") + "'"
  const identifier=(v:string)=>{assert.match(v,/^[a-z][a-z0-9_]*$/);return '"'+v+'"'}
  const normalizedPath=(p:string)=>realpathSync(p).replace(/\\/g,'/').toLowerCase()
  const normalizeSearchPath=(p:string)=>p.replace(/\s/g,'')
  const check=async(name:string,fn:()=>Promise<void>,critical=false)=>{
    try{await fn();results.push({name,status:'PASS'});console.log('PASS '+name)}
    catch(error:any){results.push({name,status:'FAIL',detail:redact(error?.message||error)});console.log('FAIL '+name);if(critical)throw new Error('Critical prerequisite failed')}
  }
  const denied=async(fn:()=>Promise<unknown>)=>{
    try{await fn()}catch(error:any){assert.equal(error.errno,'42501');return}
    throw new Error('Expected insufficient_privilege')
  }
  const abort=new Error('rollback expected successful probe')
  const rollback=async(client:SQL,fn:(tx:any)=>Promise<void>)=>{
    try{await client.begin(async tx=>{await fn(tx);throw abort})}catch(error){if(error!==abort)throw error}
  }
  const netListeners=()=>execFileSync('netstat.exe',['-ano'],{encoding:'utf8'}).split(/\r?\n/).map(l=>l.trim().split(/\s+/))
    .filter(p=>p[0]==='TCP'&&p[3]==='LISTENING'&&/:(5432|55432)$/.test(p[1]!)).map(p=>({address:p[1],pid:Number(p[4])}))
  const admin=raw(c.adminUser,c.adminPassword,'postgres')
  let target:SQL,app:SQL,migrator:SQL
  try {
    await check('Native enrollment plus SQL system identifier, data directory and connection identity',async()=>{
      const [r]=await admin`select current_user as role,session_user as login,current_database() as database,
        inet_server_addr()::text as host,inet_server_port() as port,current_setting('data_directory') as data,
        current_setting('server_version_num')::int as version,
        (select system_identifier::text from pg_catalog.pg_control_system()) as system_id,
        extract(epoch from pg_catalog.pg_postmaster_start_time())::bigint::text as started`
      assert.equal(r.role,c.adminUser);assert.equal(r.login,c.adminUser);assert.equal(r.database,'postgres')
      assert(['::1','::1/128'].includes(r.host));assert.equal(r.port,55432);assert.equal(r.system_id,c.systemIdentifier)
      assert.equal(normalizedPath(r.data),normalizedPath(c.data));assert(r.version>=160000&&r.version<170000)
      assert(Math.abs(Number(r.started)-enrolled.startTime)<=2)
      const roles=await admin`select rolname from pg_catalog.pg_roles where rolname in ('vb_owner','vb_app','vb_migrator','vb_bootstrap_operator','vb_shadow_probe')`
      assert.equal(roles.length,0)
      assert.deepEqual(netListeners().filter(p=>p.address?.endsWith(':5432')),c.originalListeners)
    },true)
    await admin.unsafe('CREATE DATABASE '+identifier(c.database))
    target=raw(c.adminUser,c.adminPassword)
    for(const role of ['anon','authenticated','service_role','authenticator'])await target.unsafe('CREATE ROLE '+role+' NOLOGIN NOINHERIT')
    await target.unsafe('CREATE ROLE vb_bootstrap_operator LOGIN NOINHERIT CREATEROLE NOCREATEDB NOSUPERUSER PASSWORD '+literal(c.operatorPassword))
    await target.unsafe('GRANT CREATE ON DATABASE '+identifier(c.database)+' TO vb_bootstrap_operator')
    await check('Current bootstrap succeeds under non-superuser NOINHERIT CREATEROLE operator',async()=>{
      const repo=resolve(fileURLToPath(new URL('../../..',import.meta.url)))
      const r=spawnSync(join(POSTGRES16_BIN,'psql.exe'),['-X','-h','::1','-p','55432','-U','vb_bootstrap_operator','-d',c.database,
        '-v','ON_ERROR_STOP=1','-f',join(repo,'apps/api/db/bootstrap/roles.sql')],{encoding:'utf8',windowsHide:true,timeout:20000,
        env:{SystemRoot:process.env.SystemRoot,PATH:process.env.PATH,TEMP:process.env.TEMP,TMP:process.env.TMP,
          PGPASSWORD:c.operatorPassword,PGSSLMODE:'disable',PGCONNECT_TIMEOUT:'5'}})
      writeFileSync(join(c.root,'bootstrap.log'),redact((r.stdout||'')+(r.stderr||'')),{mode:0o600})
      assert.equal(r.status,0,'Bootstrap failed; sanitized private log retained')
    },true)
    await target.unsafe('ALTER ROLE vb_app PASSWORD '+literal(c.appPassword))
    await target.unsafe('ALTER ROLE vb_migrator PASSWORD '+literal(c.migratorPassword))
    const runtimeEnvironment={...e};delete runtimeEnvironment.MIGRATION_DATABASE_URL
    app=createDatabaseClient(loadDatabaseConfig(runtimeEnvironment));pools.push(app)
    migrator=createDatabaseClient(loadDatabaseConfig(e,'migration'));pools.push(migrator)
    await check('Distinct runtime and migration sessions match independent native enrollment',async()=>{
      await verifyDisposableConnection(migrator,assertLocalDatabaseWrite(e,'migration'))
      await verifyDisposableConnection(app,assertLocalDatabaseWrite({...runtimeEnvironment,LOCAL_DATABASE_WRITE_APPROVAL:'integration:'+c.database},'integration'))
      const [r]=await app`select current_user as role,current_setting('search_path') as path`
      assert.equal(r.role,'vb_app');assert.equal(normalizeSearchPath(r.path),'pg_catalog,voxbazaar,pg_temp')
    },true)
    const migrations=await loadMigrations()
    await check('Inherited PUBLIC TEMP is detected and strict local migration refuses before history DDL',async()=>{
      const [r]=await target`select pg_catalog.has_database_privilege('vb_app',current_database(),'TEMP') as temp`;assert.equal(r.temp,true)
      await assert.rejects(()=>migrate(['--apply','--confirm-reviewed-migrations'],e),/PUBLIC TEMP/)
      const [history]=await target`select pg_catalog.to_regclass('voxbazaar.schema_migrations') as present`;assert.equal(history.present,null)
    },true)
    // Only this freshly identified disposable database. Never a provider/shared database.
    await target.unsafe('REVOKE TEMPORARY ON DATABASE '+identifier(c.database)+' FROM PUBLIC')
    await check('Local TEMP is false; no application/persistent DDL or database CREATE',async()=>{
      const [r]=await target`select pg_catalog.has_database_privilege('vb_app',current_database(),'TEMP') as temp,
        pg_catalog.has_database_privilege('vb_app',current_database(),'CREATE') as db_create,
        exists(select 1 from pg_catalog.pg_namespace n where pg_catalog.has_schema_privilege('vb_app',n.oid,'CREATE')) as schema_create`
      assert.equal(r.temp,false);assert.equal(r.db_create,false);assert.equal(r.schema_create,false);details.runtimeAcl=r
    },true)
    await check('Guarded local migration command applies every manifest migration',async()=>{
      await migrate(['--apply','--confirm-reviewed-migrations'],e)
      const history=await app`select id,name,sha256 from schema_migrations order by id`
      assert.deepEqual([...history].map(({id,name,sha256}:any)=>({id,name,sha256})),migrations.map(({id,name,sha256})=>({id,name,sha256})))
      details.history=[...history]
    },true)
    await check('Checksum-verified no-op rerun preserves history SELECT and receipts',async()=>{
      await migrate(['--apply','--confirm-reviewed-migrations'],e)
      const history=await app`select id,name,sha256 from schema_migrations order by id`
      assert.deepEqual([...history].map(({id,name,sha256}:any)=>({id,name,sha256})),migrations.map(({id,name,sha256})=>({id,name,sha256})))
    },true)
    await check('All application tables/sequence/history remain vb_owner-owned',async()=>{
      const rows=await target`select c.relname,pg_catalog.pg_get_userbyid(c.relowner) as owner,c.relrowsecurity as rls
        from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='voxbazaar' and c.relkind in ('r','S')`
      assert.equal(rows.length,23); // 19 before 0005-0006 added two tables and their identity sequences
      for(const r of rows){assert.equal(r.owner,'vb_owner');assert.equal(r.rls,false)}
    })
    await check('Bootstrap role defaults and raw/runtime startup paths explicitly put pg_temp last',async()=>{
      for(const [role,password] of [['vb_app',c.appPassword],['vb_migrator',c.migratorPassword]]) {
        const client=raw(role,password),[r]=await client`select current_setting('search_path') as path`
        assert.equal(normalizeSearchPath(r.path),'pg_catalog,voxbazaar,pg_temp')
      }
      const [r]=await app`select current_schema() as schema,current_schemas(false) as schemas`
      assert.equal(r.schema,'pg_catalog');assert(r.schemas.includes('voxbazaar'))
    })
    await check('Runtime inserts, updates and unqualified reads hit private application tables',async()=>{
      await app`insert into users(id,email,password_hash,full_name) values ('usr_pg_compat','pg-compat@example.test','synthetic-non-login-hash','Synthetic Compatibility User')`
      await app`update users set full_name='Synthetic Updated User' where id='usr_pg_compat'`
      const [r]=await app`select u.id,u.full_name,n.nspname from users u join pg_catalog.pg_class c on c.oid=u.tableoid join pg_catalog.pg_namespace n on n.oid=c.relnamespace`
      assert.equal(r.id,'usr_pg_compat');assert.equal(r.full_name,'Synthetic Updated User');assert.equal(r.nspname,'voxbazaar')
      await app`insert into audit_log(actor,action) values ('local-compatibility','Synthetic audit ACL check')`
      assert.equal((await app`select id from audit_log`).length,1)
    })
    const denials:[string,string][]=[
      ['private schema CREATE','CREATE TABLE voxbazaar.forbidden (id int)'],
      ['public schema CREATE','CREATE TABLE public.forbidden (id int)'],
      ['database CREATE schema','CREATE SCHEMA forbidden_schema'],
      ['CREATE TEMP','CREATE TEMP TABLE forbidden_temp (id int)'],
      ['history INSERT',"INSERT INTO schema_migrations(id,name,sha256) VALUES ('9999','forbidden',repeat('0',64))"],
      ['history UPDATE',"UPDATE schema_migrations SET name='forbidden' WHERE false"],
      ['history DELETE','DELETE FROM schema_migrations WHERE false'],
      ['history TRUNCATE','TRUNCATE voxbazaar.schema_migrations'],
      ['history DROP','DROP TABLE voxbazaar.schema_migrations'],
      ['history ALTER','ALTER TABLE voxbazaar.schema_migrations ADD COLUMN forbidden int'],
      ['users TRUNCATE','TRUNCATE voxbazaar.users CASCADE'],
      ['audit UPDATE','UPDATE audit_log SET actor=actor WHERE false'],
      ['audit DELETE','DELETE FROM audit_log WHERE false'],
      ['refund UPDATE','UPDATE refunds SET reason=reason WHERE false'],
      ['refund DELETE','DELETE FROM refunds WHERE false'],
      ['webhook identity UPDATE','UPDATE stripe_webhook_events SET event_id=event_id WHERE false'],
      ['transfer amount UPDATE','UPDATE seller_transfer_operations SET amount_cents=amount_cents WHERE false'],
      ['transfer key UPDATE','UPDATE seller_transfer_operations SET idempotency_key=idempotency_key WHERE false'],
      ['owner SET ROLE','SET LOCAL ROLE vb_owner'],
      ['migrator SET ROLE','SET LOCAL ROLE vb_migrator'],
      ['bootstrap SET ROLE','SET LOCAL ROLE vb_bootstrap_operator'],
      ['owner self-grant','GRANT vb_owner TO vb_app'],
      ['migrator self-grant','GRANT vb_migrator TO vb_app'],
      ['self CREATEROLE','ALTER ROLE vb_app CREATEROLE'],
    ]
    for(const [label,sql] of denials)await check('Runtime denied '+label,async()=>denied(()=>rollback(app,async tx=>{await tx.unsafe(sql)})))
    await check('Runtime retains only SELECT on migration history, no column-write or any table TRUNCATE',async()=>{
      const [r]=await target`select pg_catalog.has_table_privilege('vb_app','voxbazaar.schema_migrations','SELECT') as read,
        pg_catalog.has_table_privilege('vb_app','voxbazaar.schema_migrations','INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') as write,
        pg_catalog.has_any_column_privilege('vb_app','voxbazaar.schema_migrations','INSERT,UPDATE,REFERENCES') as column_write`
      assert.equal(r.read,true);assert.equal(r.write,false);assert.equal(r.column_write,false)
      const rows=await target`select c.relname from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
        where n.nspname='voxbazaar' and c.relkind='r' and pg_catalog.has_table_privilege('vb_app',c.oid,'TRUNCATE')`
      assert.equal(rows.length,0);details.historyAcl=r
    })
    await check('Runtime refund/webhook/transfer reads and permitted outcome updates still execute',async()=>{
      await app`select id from refunds limit 1`;await app`select event_id from stripe_webhook_events limit 1`
      await app`select vendor_order_id from seller_transfer_operations limit 1`
      await app`update stripe_webhook_events set outcome=outcome where false`
      await app`update seller_transfer_operations set state=state,attempt_count=attempt_count,lease_expires_at=lease_expires_at,
        last_error_code=last_error_code,stripe_transfer_id=stripe_transfer_id,completed_at=completed_at,updated_at=updated_at where false`
    })
    for(const role of ['anon','authenticated','service_role','authenticator'])
      await check('Local stub '+role+' lacks private schema usage and record access',async()=>{
        const [r]=await target`select pg_catalog.has_schema_privilege(${role},'voxbazaar','USAGE') as usage`;assert.equal(r.usage,false)
        await denied(()=>target.begin(async tx=>{await tx.unsafe('SET LOCAL ROLE '+identifier(role));await tx.unsafe('SELECT id FROM voxbazaar.users')}))
      })
    await check('Runtime has no administrative attributes or membership; migrator has only intended non-ADMIN owner SET',async()=>{
      const [r]=await target`select rolcreaterole,rolcreatedb,rolsuper,rolreplication,rolbypassrls from pg_catalog.pg_roles where rolname='vb_app'`
      for(const v of Object.values(r))assert.equal(v,false)
      const appMembership=await target`select 1 from pg_catalog.pg_auth_members where member='vb_app'::regrole`;assert.equal(appMembership.length,0)
      const rows=await target`select roleid::regrole::text as role,admin_option,set_option,inherit_option from pg_catalog.pg_auth_members where member='vb_migrator'::regrole`
      assert.equal(rows.length,1);assert.deepEqual({...rows[0]},{role:'vb_owner',admin_option:false,set_option:true,inherit_option:false})
      details.migratorMembership=[...rows]
    })
    await check('Creator ADMIN-only grant is recorded as expected PG16 behavior, never policy acceptance',async()=>{
      const rows=await target`select g.rolname as grantor,m.admin_option,m.set_option,m.inherit_option from pg_catalog.pg_auth_members m
        join pg_catalog.pg_roles g on g.oid=m.grantor where m.roleid='vb_owner'::regrole and m.member='vb_bootstrap_operator'::regrole`
      assert.equal(rows.length,1);assert.deepEqual({...rows[0]},{grantor:c.adminUser,admin_option:true,set_option:false,inherit_option:false})
      details.creatorAdmin={grants:[...rows],policyAccepted:false}
      results.push({name:'Creator retains ADMIN regrant authority; policy remains UNAPPROVED',status:'RISK'})
    })
    await check('Independent TEMP probe role cannot gain persistent DDL or runtime credentials',async()=>{
      await target.unsafe('CREATE ROLE vb_shadow_probe LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '+literal(c.shadowPassword))
      await target.unsafe('GRANT TEMPORARY ON DATABASE '+identifier(c.database)+' TO vb_shadow_probe')
      await target.unsafe('GRANT USAGE ON SCHEMA voxbazaar TO vb_shadow_probe')
      await target.unsafe('GRANT SELECT ON voxbazaar.users,voxbazaar.schema_migrations TO vb_shadow_probe')
      const [r]=await target`select pg_catalog.has_database_privilege('vb_app',current_database(),'TEMP') as app_temp,
        pg_catalog.has_database_privilege('vb_shadow_probe',current_database(),'TEMP') as probe_temp,
        exists(select 1 from pg_catalog.pg_namespace n where pg_catalog.has_schema_privilege('vb_shadow_probe',n.oid,'CREATE')) as probe_ddl`
      assert.equal(r.app_temp,false);assert.equal(r.probe_temp,true);assert.equal(r.probe_ddl,false)
    })
    const probe=new SQL({...databaseOptions(loadDatabaseConfig(runtimeEnvironment)),hostname:'::1',port:55432,database:c.database,
      username:'vb_shadow_probe',password:c.shadowPassword,tls:false,max:1});pools.push(probe)
    await check('With explicit pg_temp LAST, real temporary users/history cannot shadow private tables',async()=>{
      await probe.unsafe('CREATE TEMP TABLE users(id text)')
      await probe.unsafe("INSERT INTO pg_temp.users VALUES ('temporary_decoy')")
      await probe.unsafe('CREATE TEMP TABLE schema_migrations(id text)')
      await probe.unsafe("INSERT INTO pg_temp.schema_migrations VALUES ('temporary_decoy')")
      const [identity]=await probe`select current_user as role,current_setting('search_path') as path`;assert.equal(identity.role,'vb_shadow_probe')
      assert.equal(normalizeSearchPath(identity.path),'pg_catalog,voxbazaar,pg_temp')
      const rows=await probe`select id from users`;assert.deepEqual([...rows].map((r:any)=>r.id),['usr_pg_compat'])
      assert.equal((await probe`select id from schema_migrations`).length,migrations.length)
      const [schemas]=await probe`select current_schemas(true) as path`
      const tempIndex=schemas.path.findIndex((p:string)=>p.startsWith('pg_temp_'))
      assert(tempIndex>schemas.path.indexOf('voxbazaar'));details.shadowSchemas=schemas.path
    })
    await check('Shadow-test positive control proves implicit pg_temp precedence; restoration protects private table',async()=>{
      try {
        await probe.unsafe('SET search_path=pg_catalog,voxbazaar')
        assert.deepEqual([...(await probe`select id from users`)].map((r:any)=>r.id),['temporary_decoy'])
      } finally {await probe.unsafe('SET search_path=pg_catalog,voxbazaar,pg_temp')}
      assert.deepEqual([...(await probe`select id from users`)].map((r:any)=>r.id),['usr_pg_compat'])
    })
    await check('Untrusted and dollar-user schemas cannot redirect configured runtime queries',async()=>{
      await rollback(target,async tx=>{
        await tx.unsafe('CREATE ROLE vb_untrusted_owner NOLOGIN NOCREATEROLE')
        for(const schema of ['vb_app','vb_untrusted']) {
          await tx.unsafe('CREATE SCHEMA '+schema+' AUTHORIZATION vb_untrusted_owner')
          await tx.unsafe('CREATE TABLE '+schema+'.users(id text)')
          await tx.unsafe('ALTER TABLE '+schema+'.users OWNER TO vb_untrusted_owner')
          await tx.unsafe("INSERT INTO "+schema+".users VALUES ('untrusted_decoy')")
          await tx.unsafe('GRANT USAGE ON SCHEMA '+schema+' TO vb_app')
          await tx.unsafe('GRANT SELECT ON '+schema+'.users TO vb_app')
        }
        await tx.unsafe('SET LOCAL ROLE vb_app')
        await tx.unsafe('SET LOCAL search_path=pg_catalog,voxbazaar,pg_temp')
        const [r]=await tx`select id from users`;assert.equal(r.id,'usr_pg_compat')
        await denied(()=>rollback(app,async probeTx=>{await probeTx.unsafe('CREATE TABLE voxbazaar.forbidden_untrusted(id int)')}))
      })
      const [r]=await target`select pg_catalog.to_regnamespace('vb_app') as dollar_user,pg_catalog.to_regnamespace('vb_untrusted') as untrusted`
      assert.equal(r.dollar_user,null);assert.equal(r.untrusted,null)
    })
    await check('Final migration rerun and effective local TEMP=false survive shadow probes',async()=>{
      await migrate(['--apply','--confirm-reviewed-migrations'],e)
      const [r]=await target`select pg_catalog.has_database_privilege('vb_app',current_database(),'TEMP') as temp`;assert.equal(r.temp,false)
      assert.equal((await app`select id from users`).length,1);assert.equal((await app`select id from schema_migrations`).length,migrations.length)
    })
    await check('Hosted planner --apply rejects locally without constructing a hosted client',async()=>{
      await assert.rejects(()=>hostedPlan(['--apply']),/Hosted execution is unavailable/)
      assert.equal(outgoingHttp,0)
    })
  } catch(error:any) {
    if(!results.some(r=>r.status==='FAIL'))results.push({name:'Harness prerequisite or setup',status:'FAIL',detail:redact(error?.message||error)})
    details.remainingChecks='Not executed after prerequisite failure'
  } finally {
    await Promise.allSettled(pools.map(p=>p.close({timeout:3})))
    globalThis.fetch=oldFetch
    try {
      const verified=assertLocalDatabaseWrite(e,'migration')
      assert.equal(verified.pid,c.pid)
      const stopped=spawnSync(join(POSTGRES16_BIN,'pg_ctl.exe'),['stop','-D',verified.dataDirectory,'-m','fast','-w','-t','20'],
        {stdio:'ignore',windowsHide:true,timeout:28000})
      assert.equal(stopped.status,0);assert(!existsSync(join(verified.dataDirectory,'postmaster.pid')))
      const listeners=netListeners();assert(!listeners.some(p=>p.address?.endsWith(':55432')))
      assert.deepEqual(listeners.filter(p=>p.address?.endsWith(':5432')),c.originalListeners)
      results.push({name:'Stopped only enrolled cluster; original 5432 listeners unchanged',status:'PASS'})
      details.cleanup={stopped:true,originalServicePid:33932,originalListenersUnchanged:true}
    } catch(error:any) {results.push({name:'Safe disposable cleanup',status:'FAIL',detail:redact(error?.message||error)})}
    details.outgoingHttp=outgoingHttp
    const summary={passed:results.filter(r=>r.status==='PASS').length,failed:results.filter(r=>r.status==='FAIL').length,
      skipped:details.remainingChecks?1:0,risks:results.filter(r=>r.status==='RISK').length}
    writeFileSync(join(c.root,'compatibility-results.json'),JSON.stringify({summary,results,details},null,2)+'\n',{mode:0o600})
    console.log(JSON.stringify({summary,cleanup:details.cleanup,policyAccepted:false,outgoingHttp}))
    if(summary.failed || summary.skipped)process.exitCode=1
  }
}
if(import.meta.main) {
  try {await main(process.argv.slice(2))}
  catch {console.error('Local compatibility harness refused or failed prerequisite; no automatic retry. Inspect private enrollment.');process.exitCode=1}
}
