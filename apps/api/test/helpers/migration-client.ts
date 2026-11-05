import type { SQL } from 'bun'
import type { MigrationReceipt } from '../../db/migration-plan'

/** Source-level protocol model only. No SQL engine, sockets or PostgreSQL. */
export function fakeMigrationClient() {
  const receipts: MigrationReceipt[] = [], executed: string[] = [], events: string[] = []
  const historyAcl = { app: new Set<string>(), public: new Set<string>() }
  const state={locked:false,released:false,failId:'',fault:'',historyCreated:false,historyOwner:'vb_owner'}
  // Deliberately small ACL model: table grants/revokes only, not a SQL engine.
  function applyHistoryAcl(source: string) {
    const statements = source.replace(/--[^\n]*/g,'').toLowerCase().split(';').map(s=>s.replace(/\s+/g,' ').trim())
    for (const statement of statements) {
      const revoke = statement.match(/^revoke all on (?:table )?voxbazaar\.schema_migrations from (.+)$/) ||
        statement.match(/^revoke all on all tables in schema voxbazaar from (.+)$/)
      if (revoke) for (const role of revoke[1]!.split(',').map(s=>s.trim())) {
        if (role==='public') historyAcl.public.clear()
        if (role==='vb_app') historyAcl.app.clear()
      }
      if (/^grant select on (?:table )?voxbazaar\.schema_migrations to vb_app$/.test(statement)) historyAcl.app.add('SELECT')
    }
  }
  const historyCan = (privilege: string) => privilege==='DROP' || privilege==='ALTER'
    ? state.historyOwner==='vb_app'
    : historyAcl.app.has(privilege) || historyAcl.public.has(privilege)
  let transaction=false
  const query:any=async(strings:TemplateStringsArray,...values:any[])=>{
    const text=strings.join('?').replace(/\s+/g,' ').trim()
    if(text.includes('pg_try_advisory_lock')){events.push('lock');if(state.locked)return[{locked:false}];state.locked=true;return[{locked:true}]}
    if(text.includes('pg_advisory_unlock')){events.push('unlock');if(state.fault==='unlock-failure')throw new Error('Injected unlock error');state.locked=false;return[{unlocked:true}]}
    if(text.includes('current_user as role'))return[{role:state.fault==='elevated-login'?'postgres':'vb_migrator',login:'vb_migrator'}]
    if(text.includes('from pg_catalog.pg_roles'))return ['vb_owner','vb_migrator','vb_app'].map(rolname=>({rolname,rolsuper:false,rolcreatedb:false,rolcreaterole:false,rolreplication:false,rolbypassrls:false,rolinherit:false,rolcanlogin:rolname!=='vb_owner'}))
    if(text.includes('c.relowner'))return[{owner:state.historyOwner}]
    if(text.includes('pg_get_userbyid'))return[{owner:'vb_owner'}]
    if(text.includes('migrator_owner'))return[{migrator_owner:true,app_owner:false,app_migrator:false,app_memberships:state.fault==='runtime-membership',app_other_ddl:state.fault==='runtime-other-create',app_ddl:state.fault==='runtime-schema-create',app_db_ddl:false,app_temp:state.fault==='runtime-temp'}]
    if(text.includes("n.nspname='public'"))return[{n:state.fault==='legacy-public'?1:0}]
    if(text.includes("n.nspname='voxbazaar'"))return[{n:state.fault==='unversioned-private'?1:0}]
    if(text.includes('to_regclass'))return[{present:state.historyCreated||receipts.length?'voxbazaar.schema_migrations':null}]
    if(text.startsWith('select id, name, sha256'))return structuredClone(receipts)
    if(text.startsWith('insert into voxbazaar.schema_migrations')){
      if(!transaction)throw new Error('Receipt outside transaction')
      if(values[0]===state.failId)throw new Error('Injected migration failure')
      receipts.push({id:values[0],name:values[1],sha256:values[2]});return[]
    }
    throw new Error('Unmodelled migration-driver query')
  }
  query.unsafe=async(text:string)=>{
    if(!transaction)throw new Error('SQL outside transaction')
    if(text.startsWith('set local ')){events.push(text);return[]}
    if(text.startsWith('create table if not exists voxbazaar.schema_migrations')){state.historyCreated=true;return[]}
    if(text.startsWith('revoke all on table voxbazaar.schema_migrations')){applyHistoryAcl(text);return[]}
    if(text.startsWith('grant select on table voxbazaar.schema_migrations')){
      if(state.fault==='history-grant-failure')throw new Error('Injected history grant failure')
      applyHistoryAcl(text);return[]
    }
    applyHistoryAcl(text)
    executed.push(text);events.push('migration');return[]
  }
  query.begin=async(fn:any)=>{
    if(!state.locked||transaction)throw new Error('Transaction without exclusive session')
    const snapshot=structuredClone(receipts),size=executed.length,created=state.historyCreated
    const aclSnapshot={app:[...historyAcl.app],public:[...historyAcl.public]}
    transaction=true;events.push('begin')
    try {const result=await fn(query);events.push('commit');return result}
    catch(e){
      receipts.splice(0,receipts.length,...snapshot);executed.length=size;state.historyCreated=created
      historyAcl.app.clear();historyAcl.public.clear()
      for(const privilege of aclSnapshot.app)historyAcl.app.add(privilege)
      for(const privilege of aclSnapshot.public)historyAcl.public.add(privilege)
      events.push('rollback');throw e
    }
    finally{transaction=false}
  }
  query.release=()=>{state.released=true;events.push('release')}
  query.close=async()=>{events.push('discard');state.locked=false;state.released=true}
  const client={reserve:async()=>{state.released=false;return query}} as unknown as SQL
  return{client,receipts,executed,events,state,historyAcl,historyCan}
}
