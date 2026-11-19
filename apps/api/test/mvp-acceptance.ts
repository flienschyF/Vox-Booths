import {SQL} from 'bun'
import {readFileSync,writeFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {assertLocalApi} from '../../../scripts/mvp-gate-policy.mjs'
async function main(){
  const c=JSON.parse(readFileSync(process.argv[2],'utf8')),api=assertLocalApi(process.env.NEXT_PUBLIC_API_URL!),ready=JSON.parse(readFileSync(c.readyFile,'utf8'))
  if(ready.run!==c.run||ready.url!==api||process.env.NODE_ENV!=='test')throw Error('ACCEPTANCE_IDENTITY')
  const accounts=JSON.parse(readFileSync(c.accountsFile,'utf8')),u=new URL(c.observerUrl)
  if(u.hostname!=='127.0.0.1'||u.username!=='mvp_observer'||Number(u.port)!==c.pgPort)throw Error('OBSERVER_IDENTITY')
  const db=new SQL(c.observerUrl,{max:2,connection:{search_path:'pg_catalog,voxbazaar,pg_temp'}})
  const checks:string[]=[],nativeFetch=globalThis.fetch;let outboundDenied=0,current='prerequisites'
  // Actual frontend fetch is permitted only to THIS freshly started API. No mock response interception.
  globalThis.fetch=(async(input:any,init:any)=>{if(new URL(String(input)).origin!==api){outboundDenied++;throw Error('CLIENT_EXTERNAL_HTTP_FORBIDDEN')}return nativeFetch(input,{...init,redirect:'error'})}) as any
  const result=(status:string)=>writeFileSync(c.acceptanceResult,JSON.stringify({status,checks,passed:checks.length,failed:status==='PASS'?0:1,skipped:0,externalAttempts:outboundDenied,failedCheck:status==='FAIL'?current:null,frontendAdapter:true,realHttp:true,realPostgres:true,noChargeMode:true}))
  const check=(name:string)=>{checks.push(name);console.log('PASS '+name)}
  try{
    assert.equal((await db`select run from mvp_gate_identity`)[0].run,c.run)
    const {httpApi:client}=await import('../../web/src/api/http.js')
    const {tokenStore}=await import('../../web/src/api/client.js')
    const body=(items:any[],email=accounts.buyerA.email)=>({items,delivery:{},contact:{email,fullName:'Synthetic Gate Buyer'},address:{line1:'1 Fixture Street',line2:'',city:'Richmond',state:'VA',zip:'23219'}})
    const count=async()=>Number((await db`select count(*) as n from orders`)[0].n)
    const privateFields=(value:any)=>assert(!/checkoutKeyHash|checkoutFingerprint|pendingRefund|paymentMonitor|_accessKey|expiryClaimToken/.test(JSON.stringify(value)))
    const rawDenial=async(path:string,options:any={},forbidden:string[]=[])=>{
      const response=await fetch(api+path,{...options,redirect:'error',signal:AbortSignal.timeout(15000)})
      assert([400,403,409].includes(response.status))
      const payload=await response.json();assert.deepEqual(Object.keys(payload),['error'])
      assert.equal(typeof payload.error.code,'string')
      for(const value of forbidden)assert(!JSON.stringify(payload).includes(value))
    }
    current='frontend authentication and live catalog'
    await client.auth.login({email:accounts.buyerA.email,password:accounts.buyerA.password})
    const tokenA=tokenStore.get();assert(tokenA)
    const list=await client.catalog.products({limit:60,tags:'in-stock'})
    const picks=['product_sellerA','product_sellerB','product_sellerC'].map(id=>list.items.find((p:any)=>p.id===id))
    assert(picks.every(Boolean));assert.equal(new Set(picks.map((p:any)=>p.shop.id)).size,3)
    check(current)
    const request=body(picks.map((p:any)=>({productId:p.id,quantity:1}))),key=crypto.randomUUID()
    current='three-maker authoritative quote'
    const quote=await client.checkout.quote({items:request.items,delivery:request.delivery,destination:{state:'VA',zip:'23219'}})
    assert.equal(quote.shops.length,3);assert.deepEqual(quote.errors,[]);assert.equal(quote.totalCents,quote.itemsCents+quote.shippingCents+quote.taxCents)
    check(current)
    current='twelve concurrent same-key requests return one order'
    const before=await count(),stockBefore=await db`select id,stock from products where id in ('product_sellerA','product_sellerB','product_sellerC') order by id`
    const responses=await Promise.all(Array.from({length:12},()=>client.orders.create(request,key)))
    const order=responses[0].order
    assert.equal(new Set(responses.map((r:any)=>r.order.id)).size,1);assert.equal(new Set(responses.map((r:any)=>r.accessKey)).size,1)
    assert.equal(order.vendorOrders.length,3);assert.equal(order.totalCents,quote.totalCents);assert.equal(order.payment.provider,'none');assert.equal(responses[0].payment.mode,'none')
    assert.equal(await count(),before+1);assert.equal(Number((await db`select count(*) as n from vendor_orders where order_id=${order.id}`)[0].n),3)
    check(current)
    current='PostgreSQL inventory allocated exactly once'
    const stockAfter=await db`select id,stock from products where id in ('product_sellerA','product_sellerB','product_sellerC') order by id`
    for(let i=0;i<stockBefore.length;i++)assert.equal(stockAfter[i].stock,stockBefore[i].stock-1)
    for(const v of order.vendorOrders)assert.equal(v.payoutCents,v.subtotalCents+v.shippingCents-v.platformFeeCents)
    check(current)
    current='changed intent with same key conflicts and writes nothing'
    await assert.rejects(client.orders.create({...request,contact:{...request.contact,phone:'2025550100'}},key),(e:any)=>e.status===409&&e.code==='IDEMPOTENCY_KEY_REUSED')
    assert.equal(await count(),before+1);assert.deepEqual(await db`select id,stock from products where id in ('product_sellerA','product_sellerB','product_sellerC') order by id`,stockAfter)
    check(current)
    current='last-item committed response can be lost and recovered through frontend adapter'
    tokenStore.set(null)
    const guestBody=body([{productId:'product_last',quantity:1}],'guest@mvp.example.test'),guestKey=crypto.randomUUID()
    // Discard the successful application result. The real server has already committed before recovery.
    await client.orders.create(guestBody,guestKey)
    assert.equal((await db`select stock from products where id='product_last'`)[0].stock,0)
    assert((await client.checkout.quote({items:guestBody.items})).errors.length>0)
    const afterLost=await count(),recovered=await client.orders.create(guestBody,guestKey,true)
    assert.equal(await count(),afterLost);assert.equal((await db`select stock from products where id='product_last'`)[0].stock,0)
    assert.equal(recovered.order.vendorOrders[0].items[0].productId,'product_last');privateFields(recovered.order)
    const allocated=await db`select order_id from vendor_orders where items @> '[{"productId":"product_last"}]'::jsonb`
    assert.equal(allocated.length,1);assert.equal(allocated[0].order_id,recovered.order.id)
    check(current)
    current='wrong and missing recovery keys cannot return an order'
    await assert.rejects(client.orders.create(guestBody,undefined,true),(e:any)=>e.status===400&&e.code==='CHECKOUT_RECOVERY_KEY_REQUIRED')
    await assert.rejects(client.orders.create(guestBody,crypto.randomUUID(),true),(e:any)=>e.status===409&&e.code==='CHECKOUT_RECOVERY_NOT_FOUND')
    await assert.rejects(client.orders.create({...guestBody,contact:{...guestBody.contact,email:'wrong@mvp.example.test'}},guestKey,true),(e:any)=>e.status===409)
    await rawDenial('/api/orders?recover=1',{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify(guestBody)},[recovered.order.id,recovered.accessKey])
    await rawDenial('/api/orders?recover=1',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(guestBody)},[recovered.order.id,recovered.accessKey])
    assert.equal(await count(),afterLost);check(current)
    current='buyer identity scopes recovery and private order reads'
    await client.auth.login({email:accounts.buyerB.email,password:accounts.buyerB.password})
    await assert.rejects(client.orders.create(request,key,true),(e:any)=>e.status===409&&e.code==='CHECKOUT_RECOVERY_NOT_FOUND')
    await assert.rejects(client.orders.get(order.id),(e:any)=>e.status===403)
    await rawDenial('/api/orders/'+order.id,{headers:{Authorization:'Bearer '+tokenStore.get()}},[order.id,responses[0].accessKey,accounts.buyerA.email])
    await assert.rejects(client.orders.get(recovered.order.id),(e:any)=>e.status===403)
    check(current)
    current='guest order access credentials are required and never echoed by GET'
    tokenStore.set(null)
    await assert.rejects(client.orders.get(recovered.order.id),(e:any)=>e.status===403)
    await assert.rejects(client.orders.get(recovered.order.id,'wrong-key'),(e:any)=>e.status===403)
    await rawDenial('/api/orders/'+recovered.order.id,{},[recovered.order.id,recovered.accessKey,'guest@mvp.example.test'])
    const guest=await client.orders.get(recovered.order.id,recovered.accessKey);assert.equal(guest.id,recovered.order.id);privateFields(guest)
    assert(!JSON.stringify(guest).includes(recovered.accessKey));check(current)
    current='payment resume rejects missing and incorrect ownership without provider access'
    await assert.rejects(client.orders.resume(recovered.order.id),(e:any)=>e.status===403)
    await assert.rejects(client.orders.resume(recovered.order.id,'wrong-key'),(e:any)=>e.status===403)
    const resumed=await client.orders.resume(recovered.order.id,recovered.accessKey);assert.equal(resumed.order.id,recovered.order.id);assert.equal(resumed.payment.mode,'none')
    check(current)
    current='owner retries survive a fresh adapter token state'
    tokenStore.set(tokenA);assert.equal((await client.orders.create(request,key,true)).order.id,order.id);assert.equal(await count(),afterLost)
    check(current)
    result('PASS')
  }catch{result('FAIL');throw Error('MVP_ACCEPTANCE_FAILED: '+current)}finally{await db.close();globalThis.fetch=nativeFetch}
}
main().catch(e=>{console.error(e.message?.startsWith('MVP_ACCEPTANCE_FAILED:')?e.message:'MVP_ACCEPTANCE_PREREQUISITE_FAILED');process.exitCode=1})
