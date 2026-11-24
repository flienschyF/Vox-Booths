import {sql,audit,type Tx} from './db'
import type {ConnectOperation} from './connect-policy'
export interface ConnectContext {
 shop:any;payout:any;operation:ConnectOperation|null;at:number
 insert(op:ConnectOperation):Promise<void>
 save(op:ConnectOperation):Promise<void>
 bind(id:string):Promise<void>
 status(status:string):Promise<void>
 accountAvailable(id:string):Promise<boolean>
 audit(action:string):Promise<void>
}
export interface ConnectStore {ready():Promise<boolean>;transaction<T>(shopId:string,fn:(c:ConnectContext)=>Promise<T>):Promise<T>}
const operation=(r:any):ConnectOperation|null=>r?Object.fromEntries(Object.entries(r).map(([k,v])=>[k,v instanceof Date?v.toISOString():v])) as unknown as ConnectOperation:null
export const connectStore:ConnectStore={
 async ready(){
  const [r]=await sql`select to_regclass('voxbazaar.connect_account_operations')::text as name`
  if(!r?.name)return false
  const [shape]=await sql`select count(*)::int as n from pg_attribute where attrelid='voxbazaar.connect_account_operations'::regclass
    and attname=any(array['last_request_outcome','retry_policy','provider_http_status','next_attempt_at','first_dispatch_at','dispatch_state']) and not attisdropped`
  if(shape.n!==6)return false
  const [p]=await sql`select current_user as role,rolsuper,rolcreaterole,rolcreatedb,rolbypassrls,
   pg_has_role(current_user,'vb_owner','MEMBER') as owner,
   has_table_privilege(current_user,'voxbazaar.connect_account_operations','SELECT') as sel,
   has_table_privilege(current_user,'voxbazaar.connect_account_operations','INSERT') as ins,
   has_table_privilege(current_user,'voxbazaar.connect_account_operations','UPDATE,DELETE,TRUNCATE') as broad,
   (select bool_and(has_column_privilege(current_user,'voxbazaar.connect_account_operations',c,'UPDATE'))
    from unnest(array['state','attempt_count','first_attempt_at','lease_expires_at','claim_token','linked_account_id','candidate_account_id','last_error_code','response_sha256','updated_at','last_request_outcome','retry_policy','provider_http_status','next_attempt_at','dispatch_state']) as c) as mutable,
   (select bool_or(has_column_privilege(current_user,'voxbazaar.connect_account_operations',c,'UPDATE'))
    from unnest(array['shop_id','operation_key','platform_account_id','api_version','request_parameters','request_sha256','created_at','first_dispatch_at']) as c) as immutable
   from pg_roles where rolname=current_user`
  const [g]=await sql`select
   (select count(*)::int from pg_trigger where tgrelid='voxbazaar.connect_account_operations'::regclass and tgname='protect_connect_operation' and tgenabled='O') as journal_guard,
   (select count(*)::int from pg_trigger where tgrelid='voxbazaar.payout_accounts'::regclass and tgname='protect_connect_binding' and tgenabled='O') as binding_guard`
  return p.role==='vb_app'&&!p.rolsuper&&!p.rolcreaterole&&!p.rolcreatedb&&!p.rolbypassrls&&!p.owner&&p.sel&&p.ins&&!p.broad&&p.mutable&&!p.immutable&&g.journal_guard===1&&g.binding_guard===1
 },
 async transaction<T>(shopId:string,fn:(c:ConnectContext)=>Promise<T>):Promise<T>{
  return sql.begin(async(raw:Tx)=>{
   // Fixed lock order, database clock after locks. Provider I/O occurs outside this transaction.
   const [shop]=await raw`select * from shops where id=${shopId} for share`
   const [payout]=await raw`select * from payout_accounts where shop_id=${shopId} for update`
   const [row]=await raw`select * from connect_account_operations where shop_id=${shopId} for update`
   const [clock]=await raw`select clock_timestamp() as at`
   const c:ConnectContext={shop,payout,operation:operation(row),at:new Date(clock.at).getTime(),
    async insert(o){await raw`insert into connect_account_operations(shop_id,operation_key,platform_account_id,api_version,request_parameters,request_sha256,dispatch_state,retry_policy)
      values(${o.shop_id},${o.operation_key},${o.platform_account_id},${o.api_version},${o.request_parameters},${o.request_sha256},'never_dispatched','replay')`;c.operation=o},
    async save(o){const [saved]=await raw`update connect_account_operations set state=${o.state},attempt_count=${o.attempt_count},first_attempt_at=coalesce(first_attempt_at,${o.first_attempt_at}),
      lease_expires_at=${o.lease_expires_at},claim_token=${o.claim_token},linked_account_id=${o.linked_account_id},candidate_account_id=${o.candidate_account_id},
      last_error_code=${o.last_error_code},response_sha256=${o.response_sha256},
      last_request_outcome=${o.last_request_outcome??null},retry_policy=${o.retry_policy??'review'},provider_http_status=${o.provider_http_status??null},next_attempt_at=${o.next_attempt_at??null},dispatch_state=${o.dispatch_state??'legacy_unknown'},updated_at=clock_timestamp() where shop_id=${o.shop_id}
      returning first_dispatch_at`;if(!saved)throw Error('CONNECT_OPERATION_SAVE_FAILED');o.first_dispatch_at=saved.first_dispatch_at?new Date(saved.first_dispatch_at).toISOString():null;c.operation=o},
    async bind(id){await raw`update payout_accounts set stripe_account_id=${id} where shop_id=${shopId}`;payout.stripe_account_id=id},
    async status(status){await raw`update payout_accounts set status=${status} where shop_id=${shopId}`},
    async accountAvailable(id){
     await raw`select pg_advisory_xact_lock(hashtextextended(${id},893176))`
     const rows=await raw`select shop_id from payout_accounts where stripe_account_id=${id} and shop_id<>${shopId}`
     return rows.length===0
    },
    async audit(action){await audit('connect',action,raw)},
   };return fn(c)
  })
 }
}