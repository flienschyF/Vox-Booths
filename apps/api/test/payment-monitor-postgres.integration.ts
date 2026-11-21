// Explicit test-owned local cluster only. Fixture DDL, no migrations, no provider/network calls.
import assert from 'node:assert/strict'
import { realpathSync } from 'node:fs'
import { createPaymentMonitor, MONITOR_LEASE_MS } from '../src/lib/payment-monitor'
import { SQL } from 'bun'
const cluster = process.argv.find(a=>a.startsWith('--private-cluster='))?.slice('--private-cluster='.length)
if (!import.meta.main || !cluster) throw new Error('Use validate-checkout-postgres.mjs --monitor with a NEW private cluster')
const url = new URL(process.env.DATABASE_URL || '')
assert.equal(url.hostname,'127.0.0.1'); assert.equal(url.username,'checkout_fixture'); assert.equal(url.pathname,'/postgres')
globalThis.fetch = (async()=>{throw new Error('Network/provider access forbidden')}) as any
const { sql } = await import('../src/lib/db')
const { createPaymentMonitorStore, assertPaymentMonitorPrivileges } = await import('../src/lib/payment-monitor-store')
const { createStripeWebhookProcessor } = await import('../src/lib/stripe-webhooks')
const normalize = (s:string)=>realpathSync(s).replaceAll('\\','/').toLowerCase()
let at=Date.parse('2026-11-09T12:00:00Z'), notifications=0
const policy = { warnMinutes:60,reconcileMinutes:180,recheckMinutes:15 }
let runtime: SQL | undefined
let paymentMonitorStore: ReturnType<typeof createPaymentMonitorStore>
const monitor = ()=>createPaymentMonitor(paymentMonitorStore,policy,()=>at)
const results:string[]=[]
async function seed(id:string,age=180) {
  const payment={provider:'stripe',status:'requires_payment',intentId:'pi_'+id, reservationExpiresAt:new Date(at-30*60_000).toISOString()}
  await sql`insert into orders values(${id},'fixture@example.test',1000,100,60,1160,${new Date(at-age*60_000)},${payment})`
  await sql`insert into vendor_orders values(${id+'-vo'},${id},'shop','awaiting_shipment',${[]},${[{productId:'p',quantity:1}]},1000,100,60)`
}
const order=async(id:string)=>(await sql`select * from orders where id=${id}`)[0]
const event=(id:string,type:string,eventId:string)=>JSON.stringify({id:eventId,type,livemode:false,data:{object:{id:'pi_'+id,metadata:{order_id:id},amount:1160,amount_received:1160,currency:'usd',latest_charge:'ch_fixture',status:type.endsWith('succeeded')?'succeeded':'canceled'}}})
const webhook=createStripeWebhookProcessor(undefined,async()=>true,async()=>{notifications++},()=>at)
try {
  assert.equal(normalize((await sql`show data_directory`)[0].data_directory),normalize(cluster))
  await sql`create table public.orders(id text primary key,email text,items_cents integer,shipping_cents integer,tax_cents integer,total_cents integer,created_at timestamptz,payment jsonb)`
  await sql`create table public.vendor_orders(id text primary key,order_id text,shop_id text,status text,history jsonb,items jsonb,subtotal_cents integer,shipping_cents integer,tax_cents integer)`
  await sql`create table public.products(id text primary key,stock integer,variants jsonb,updated_at timestamptz default now())`
  await sql`create table public.audit_log(id bigserial primary key,actor text,action text)`
  await sql`create table public.stripe_webhook_events(event_id text primary key,event_type text,object_id text,stripe_account_id text,livemode boolean,payload_sha256 char(64),outcome text)`
  await sql`insert into products(id,stock) values('p',0)`
  await sql`create role m3_monitor_fixture login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls`
  await sql`grant usage on schema public to m3_monitor_fixture`
  await sql`grant select on orders,vendor_orders to m3_monitor_fixture`
  await sql`grant update(payment) on orders to m3_monitor_fixture`
  await sql`grant update(status) on vendor_orders to m3_monitor_fixture`
  await sql`grant insert(actor,action) on audit_log to m3_monitor_fixture`
  await sql`grant usage on sequence public.audit_log_id_seq to m3_monitor_fixture`
  runtime = new SQL({hostname:'127.0.0.1',port:Number(url.port),username:'m3_monitor_fixture',database:'postgres',tls:false,max:4,connection:{search_path:'pg_catalog,public,pg_temp'}})
  paymentMonitorStore = createPaymentMonitorStore(runtime)
  const [identity]=await runtime`select current_user as role,has_schema_privilege(current_user,'public','CREATE') as ddl,has_table_privilege(current_user,'orders','TRUNCATE') as trunc`
  assert.equal(identity.role,'m3_monitor_fixture');assert.equal(identity.ddl,false);assert.equal(identity.trunc,false)
  await assertPaymentMonitorPrivileges(runtime,'m3_monitor_fixture')
  await assert.rejects(assertPaymentMonitorPrivileges(runtime))
  await sql`revoke update(status) on vendor_orders from m3_monitor_fixture`
  await assert.rejects(assertPaymentMonitorPrivileges(runtime,'m3_monitor_fixture'))
  await sql`grant update(status) on vendor_orders to m3_monitor_fixture`
  await sql`create role vb_owner nologin`
  await sql`grant vb_owner to m3_monitor_fixture`
  await assert.rejects(assertPaymentMonitorPrivileges(runtime,'m3_monitor_fixture'))
  await sql`revoke vb_owner from m3_monitor_fixture`
  await assertPaymentMonitorPrivileges(runtime,'m3_monitor_fixture')
  results.push('connected role gate rejects wrong identity, missing row-lock grant and owner membership')
  results.push('worker executes with scoped runtime SELECT/UPDATE(payment), vendor locking and append-only audit privileges')
  await seed('concurrent')
  const concurrent=await Promise.all(Array.from({length:8},()=>monitor().run(1)))
  assert.equal(concurrent.reduce((n,r)=>n+r.counts.reconciliation,0),1)
  assert.equal((await sql`select * from audit_log`).length,1)
  assert.equal((await order('concurrent')).payment.status,'requires_payment')
  assert.equal((await sql`select stock from products where id='p'`)[0].stock,0)
  results.push('atomic SKIP LOCKED claims and row validation escalate once under eight concurrent workers')

  await seed('locked');await seed('available')
  let locked!:()=>void,release!:()=>void
  const acquired=new Promise<void>(r=>locked=r),hold=new Promise<void>(r=>release=r)
  const holding=sql.begin(async tx=>{await tx`select id from orders where id='locked' for update`;locked();await hold})
  await acquired
  try{assert.equal((await monitor().run(1)).counts.reconciliation,1);assert.equal((await order('available')).payment.reconciliationRequired,true)}
  finally{release();await holding}
  await monitor().run(1)
  results.push('a locked oldest order is skipped without starving the next eligible row')

  await seed('crashed');await paymentMonitorStore.claim(1,at,MONITOR_LEASE_MS)
  assert.equal((await monitor().run()).counts.selected,0)
  at+=MONITOR_LEASE_MS;assert.equal((await monitor().run()).counts.reconciliation,1)
  results.push('committed claims survive restart and recover at the lease boundary')

  await seed('timeout')
  let vendorLocked!:()=>void,releaseVendor!:()=>void
  const vendorAcquired=new Promise<void>(r=>vendorLocked=r),vendorHold=new Promise<void>(r=>releaseVendor=r)
  const vendorTransaction=sql.begin(async tx=>{await tx`select id from vendor_orders where id='timeout-vo' for update`;vendorLocked();await vendorHold})
  await vendorAcquired
  try{assert.equal((await monitor().run(1)).counts.errors,1);assert.equal((await order('timeout')).payment.reconciliationRequired,undefined)}
  finally{releaseVendor();await vendorTransaction}
  at+=MONITOR_LEASE_MS;assert.equal((await monitor().run(1)).counts.reconciliation,1)
  results.push('real one-second lock timeout rolls back escalation; retry keeps stock and records one escalation')

  await seed('bad',240);await sql`update orders set total_cents=1 where id='bad'`;await seed('good')
  assert.equal((await monitor().run(1)).counts.invalid,1);assert.equal((await monitor().run(1)).counts.reconciliation,1)
  assert.equal((await order('bad')).payment.reconciliationRequired,undefined)
  results.push('invalid financial head rows are deferred and never block later valid candidates')

  await seed('race')
  const raw=event('race','payment_intent.succeeded','evt_race')
  await Promise.all([monitor().run(1),webhook(raw,'signature'),webhook(raw,'signature')])
  const raced=(await order('race')).payment
  assert(raced.status==='paid'||raced.reconciliationRequired===true)
  assert.equal(raced.stockReleasedAt,undefined);assert.equal(notifications,raced.status==='paid'?1:0)
  results.push('actual receipt uniqueness and parent locks serialize a duplicate success versus escalation race')

  await seed('held');await monitor().run(1)
  const cancel=event('held','payment_intent.canceled','evt_held_cancel')
  await Promise.all([webhook(cancel,'signature'),webhook(cancel,'signature')])
  await webhook(event('held','payment_intent.succeeded','evt_held_paid'),'signature')
  const held=(await order('held')).payment
  assert.equal(held.reconciliationRequired,true);assert.equal(held.status,'requires_payment');assert.equal(held.stockReleasedAt,undefined)
  assert.equal((await sql`select stock from products where id='p'`)[0].stock,0)
  results.push('late duplicate cancellation and reordered success preserve the review hold and inventory')
  for(const [id,next] of [['corrupt_schedule','not-a-number'],['future_schedule',9000000000000000]] as const){
    await seed(id);await sql`update orders set payment=jsonb_set(payment,'{paymentMonitor}',${{nextCheckAtMs:next}}) where id=${id}`
    assert.equal((await monitor().run(1)).counts.reconciliation,1)
    assert.equal((await order(id)).payment.reconciliationRequired,true)
  }
  results.push('malformed or implausibly future retry metadata cannot suppress monitoring or break numeric casts')
  const queue=await paymentMonitorStore.queue(at,policy);assert(queue.reviewRequired>=1);assert(queue.oldestUnresolvedAgeMs>=180*60_000)
  results.push('real aggregate monitoring counters include persistent review backlog without payment identifiers')
  await seed('long_reservation',1440)
  await sql`update orders set payment=payment||${{reservationExpiresAt:new Date(at+24*3600_000).toISOString()}} where id='long_reservation'`
  await monitor().run(100)
  assert.equal((await order('long_reservation')).payment.reconciliationRequired,undefined)
  results.push('stored future expiration overrides stale order age in PostgreSQL')
  await sql`update orders set payment=payment||${{status:'paid',reconciliationRequired:true,refundReconciliationRequired:true}}`
  assert.equal((await paymentMonitorStore.queue(at,policy)).reviewRequired,0)
  results.push('resolved historical review flags do not count as active review backlog')
  const realAt=await paymentMonitorStore.databaseTime!()
  await seed('database_clock',1440)
  await sql`update orders set created_at=${new Date(realAt-1440*60_000)},payment=payment||${{reservationExpiresAt:new Date(realAt+3600_000).toISOString()}} where id='database_clock'`
  const hostNow=Date.now
  Date.now=()=>realAt+365*86400_000
  try{
    const dbMonitor=createPaymentMonitor(paymentMonitorStore,policy)
    assert.equal((await dbMonitor.run(100)).counts.reconciliation,0)
    assert.equal((await order('database_clock')).payment.reconciliationRequired,undefined)
  }finally{Date.now=hostNow}
  results.push('production clock path uses PostgreSQL time despite one-year host skew')
  const audits=await sql`select action from audit_log`
  assert(audits.some((r:any)=>r.action.includes('Order concurrent:')))
  results.push('internal persisted audit identifies affected order')
  const version=(await sql`show server_version`)[0].server_version
  console.log(JSON.stringify({status:'PASS',checks:results,postgresVersion:version,postgres:'private native cluster',migrationsExecuted:false,providerCalls:0}))
}finally{if(runtime)await runtime.close();await sql.close()}
