// Explicit local integration fixture. Not discovered by bun test/test:offline. No application migrations.
import assert from 'node:assert/strict'
import {realpathSync} from 'node:fs'
const cluster=process.argv.find(a=>a.startsWith('--private-cluster='))?.split('=').slice(1).join('=')
if(!import.meta.main||!cluster)throw new Error('Use scripts/validate-checkout-postgres.mjs with a NEW private cluster')
const url=new URL(process.env.DATABASE_URL||'')
assert.equal(url.hostname,'127.0.0.1');assert.equal(url.username,'checkout_fixture');assert.equal(url.pathname,'/postgres')
globalThis.fetch=(async()=>{throw new Error('Provider/network access forbidden')}) as any
const {sql}=await import('../src/lib/db')
const {paymentStore}=await import('../src/lib/payment-store')
const {createReservationService}=await import('../src/lib/checkout-safety')
const normalize=(s:string)=>realpathSync(s).replaceAll('\\','/').toLowerCase()
const checks:string[]=[]
try {
 assert.equal(normalize((await sql`show data_directory`)[0].data_directory),normalize(cluster))
 await sql`create table public.orders (id text primary key, email text, total_cents integer, created_at timestamptz, payment jsonb)`
 await sql`create table public.vendor_orders (id text primary key, order_id text, status text, history jsonb, items jsonb)`
 await sql`create table public.products (id text primary key, stock integer, variants jsonb, updated_at timestamptz default now())`
 await sql`create table public.audit_log (actor text, action text)`
 const now=Date.parse('2026-11-09T12:00:00Z')
 for(const [id,flags] of [['a-payment-review',{reconciliationRequired:true}],['b-refund-review',{refundReconciliationRequired:true}],['c-eligible',{}]] as const){
  await sql`insert into orders values (${id},'fixture@example.test',1000,'2026-11-09T10:00:00Z',${{provider:'stripe',status:'requires_payment',intentId:'pi_'+id,reservationExpiresAt:'2026-11-09T11:00:00Z',...flags}})`
  await sql`insert into vendor_orders values (${id+'-vo'},${id},'awaiting_shipment',${[]},${[{productId:'p',quantity:1}]})`
 }
 await sql`insert into products (id,stock) values ('p',0)`
 assert.deepEqual(await paymentStore.expiredReservations(1,60,new Date(now).toISOString()),['c-eligible']);checks.push('real SQL excludes both review flags with batch limit one')
 // Verify the actual store FOR UPDATE serializes writers, independently of provider mocks.
 let locked!:()=>void,release!:()=>void
 const acquired=new Promise<void>(r=>locked=r),hold=new Promise<void>(r=>release=r)
 const first=paymentStore.transaction(async tx=>{await tx.lockOrder('c-eligible');locked();await hold})
 await acquired;let secondAcquired=false
 const second=paymentStore.transaction(async tx=>{await tx.lockOrder('c-eligible');secondAcquired=true})
 await Bun.sleep(50);assert.equal(secondAcquired,false);release();await Promise.all([first,second]);assert.equal(secondAcquired,true);checks.push('actual order row locks serialize concurrent transactions')
 let calls=0
 const provider=async(path:string)=>{calls++;assert(path.includes('pi_c-eligible'));return{id:'pi_c-eligible',metadata:{order_id:'c-eligible'},amount:1000,currency:'usd',livemode:false,status:path.endsWith('/cancel')?'canceled':'requires_payment_method'}}
 const service=()=>createReservationService(paymentStore,provider as any,()=>now)
 await Promise.all([service().expire(1),service().expire(1)])
 for(let i=0;i<3;i++)assert.deepEqual(await service().expire(1),[])
 assert.equal((await sql`select stock from products where id='p'`)[0].stock,1)
 assert.equal(calls,2);assert.equal((await sql`select * from audit_log`).length,1)
 assert((await sql`select payment from orders where id='c-eligible'`)[0].payment.stockReleasedAt)
 for(const id of ['a-payment-review','b-refund-review'])assert.equal((await sql`select payment from orders where id=${id}`)[0].payment.stockReleasedAt,undefined)
 checks.push('concurrent expiry claims cancel once, restore stock once, preserve review rows and survive restarts')
 console.log(JSON.stringify({status:'PASS',checks,provider:'in-process mock',migrationsExecuted:false}))
}finally{await sql.close()}
