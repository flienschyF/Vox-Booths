// Disposable MVP cluster only. Real HTTP/SQL; no native provider fetch is ever delegated.
import {readFileSync,writeFileSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {strict as assert} from 'node:assert'
import {randomUUID,createHmac} from 'node:crypto'
import {stripeTestCredentialDigest,STRIPE_API_VERSION} from '../src/lib/stripe-test-config'
async function main(){
 const c=JSON.parse(readFileSync(process.argv[2],'utf8')),target=new URL(c.adminUrl)
 if(target.hostname!=='127.0.0.1'||target.username!=='mvp_fixture_admin'||Number(target.port)!==c.pgPort||!c.data.includes('mvp-native-')||process.env.NODE_ENV!=='test')throw Error('UNSAFE_FIXTURE')
 for(const k of ['STRIPE_SECRET_KEY','STRIPE_WEBHOOK_SECRET','STRIPE_TEST_CREDENTIAL_DIGEST'])if(process.env[k])throw Error('CREDENTIALS_REFUSED')
 if(process.env.PAYMENT_SAFETY_ENABLED==='true'||process.env.PAYMENT_MONITOR_ENABLED==='true')throw Error('ACTIVATION_ENV_REFUSED')
 Object.assign(process.env,{DATABASE_URL:c.adminUrl.replace('mvp_fixture_admin@','vb_app@'),DATABASE_SCHEMA:'voxbazaar',DATABASE_SSL_MODE:'disable',JWT_SECRET:'mvp-local-synthetic-secret-never-production',NODE_ENV:'test',PAYMENT_SAFETY_ENABLED:'false',PAYMENT_MONITOR_ENABLED:'false',STRIPE_SECRET_KEY:'',STRIPE_WEBHOOK_SECRET:'',RESEND_API_KEY:'',S3_BUCKET:'',SHIPPO_API_KEY:'',ALLOW_UNPAID_TEST_ORDERS:'false',CHECKOUT_RATE_LIMIT_PER_IP:'1000',CHECKOUT_RATE_LIMIT_PER_IDENTITY:'1000'})
 const {env}=await import('../src/lib/env'),native=globalThis.fetch,checks:string[]=[],requests:any[]=[],provider=new Map<string,any>()
 let api='',server:ReturnType<typeof Bun.serve>|undefined,externalAttempts=0,apiErrors=0,loseResponse=false,current='identity',db:any
 const priorError=console.error;console.error=()=>{apiErrors++}
 // Only isolated in-memory fixture settings are enabled; activation environment flags stay false.
 Object.assign(env,{stripeSecretKey:'sk_test_postgres_fixture',stripeWebhookSecret:'whsec_postgres_fixture',stripeTestPublishableKey:'pk_test_postgres_fixture',stripeTestAccountId:'acct_postgresfixture',paymentSafetyEnabled:true})
 env.stripeTestCredentialDigest=stripeTestCredentialDigest(env)
 globalThis.fetch=(async(input:any,init:any={})=>{
  const u=new URL(String(input));if(api&&u.origin===api)return native(input,{...init,redirect:'error',signal:AbortSignal.timeout(15000)})
  if(u.origin!=='https://api.stripe.com'){externalAttempts++;throw Error('EXTERNAL_FORBIDDEN')}
  const path=u.pathname.slice(3),h=init.headers||{},f=new URLSearchParams(String(init.body||''));requests.push({path,method:init.method,key:h['Idempotency-Key'],version:h['Stripe-Version'],body:String(init.body||'')})
  if(path==='/payment_intents'&&init.method==='POST'){
   const key=h['Idempotency-Key'];let pi=provider.get(key)
   if(!pi){pi={id:'pi_pgfixture'+(provider.size+1),amount:Number(f.get('amount')),currency:f.get('currency'),metadata:{order_id:f.get('metadata[order_id]')},livemode:false,status:'requires_payment_method',client_secret:'synthetic_pg_secret',payment_method_types:f.has('allowed_payment_method_types[0]')?['card']:['card','us_bank_account']};provider.set(key,pi)}
   if(loseResponse){loseResponse=false;throw Error('Synthetic response loss')};return Response.json(pi)
  }
  const pi=[...provider.values()].find(p=>path==='/payment_intents/'+p.id)
  if(pi&&init.method==='GET')return Response.json(pi)
  throw Error('UNMODELED_PROVIDER_FIXTURE')
 }) as any
 const file=join(dirname(c.workflowResult),'stripe-safety-postgres-result.json')
 try{
  const {sql}=await import('../src/lib/db');db=sql
  const [identity]=await sql`select current_user,session_user,inet_server_port() as port,(select run from mvp_gate_identity) as run`
  assert.equal(identity.current_user,'vb_app');assert.equal(identity.session_user,'vb_app');assert.equal(identity.run,c.run);assert.equal(Number(identity.port),c.pgPort)
  const {handle}=await import('../src/index'),{signAccess}=await import('../src/lib/auth')
  server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(req,srv)=>handle(req,srv)});api=server.url.origin
  const token=await signAccess('mvp_buyerA'),body={items:[{productId:'product_sellerA',quantity:1}],delivery:{},contact:{email:'buyera@mvp.example.test',fullName:'Synthetic Stripe Gate'},address:{line1:'1 Fixture Street',city:'Richmond',state:'VA',zip:'23219'}}
  const call=async(path:string,method='GET',data?:any,key?:string)=>{const r=await fetch(api+path,{method,headers:{Authorization:'Bearer '+token,...(data?{'Content-Type':'application/json'}:{}),...(key?{'Idempotency-Key':key}:{})},body:data?JSON.stringify(data):undefined});return {status:r.status,json:await r.json() as any}}
  const check=()=>{checks.push(current);console.log('PASS '+current)}
  current='live configuration denied before order creation or stock/provider changes'
  const before=(await sql`select stock from products where id='product_sellerA'`)[0].stock
  env.stripeSecretKey='sk_live_synthetic_rejected';assert.equal((await call('/api/orders','POST',body,randomUUID())).status,503);assert.equal(requests.length,0);assert.equal((await sql`select stock from products where id='product_sellerA'`)[0].stock,before);env.stripeSecretKey='sk_test_postgres_fixture';check()
  current='real same-key checkout persists private card profile and reserves once'
  const key=randomUUID(),rows=await Promise.all(Array.from({length:8},()=>call('/api/orders','POST',{...body,paymentRequestProfile:'legacy-v1',allowed_payment_method_types:['us_bank_account']},key)))
  assert(rows.every(r=>r.status===201));const order=rows[0].json.data.order,id=order.id;assert(rows.every(r=>r.json.data.order.id===id));assert.equal(provider.size,1)
  assert.equal((await sql`select stock from products where id='product_sellerA'`)[0].stock,before-1)
  const [stored]=await sql`select * from orders where id=${id}`;assert.equal(stored.payment.paymentRequestProfile,'card-v2');assert(!JSON.stringify(order).includes('paymentRequestProfile'))
  assert(requests.filter(r=>r.method==='POST').every(r=>r.version===STRIPE_API_VERSION&&r.key.endsWith('payment-v2-card')));check()
  current='changed same-key request conflicts without a new intent'
  assert.equal((await call('/api/orders','POST',{...body,items:[{productId:'product_sellerA',quantity:2}]},key)).status,409);assert.equal(provider.size,1);check()
  current='lost response retry preserves key request intent and allocation'
  const retryKey=randomUUID();loseResponse=true;assert.equal((await call('/api/orders','POST',body,retryKey)).status,502);const retry=await call('/api/orders','POST',body,retryKey);assert.equal(retry.status,201);assert.equal(provider.size,2)
  const attempts=requests.filter(r=>r.method==='POST'&&r.body.includes(encodeURIComponent(retry.json.data.order.id)));assert(attempts.length>=2);assert.equal(attempts[0].key,attempts[1].key);assert.equal(attempts[0].body,attempts[1].body);assert.equal((await sql`select stock from products where id='product_sellerA'`)[0].stock,before-2);check()
  // Fixture INSERTs model pre-upgrade v1 rows; no existing payment attempt is rewritten.
  const legacy=async(stale=false)=>{
   const old='LEGACY-'+randomUUID(),payment={provider:'stripe',status:'requires_payment',reservationExpiresAt:new Date(Date.now()+600000).toISOString()}
   await sql.begin(async(tx:any)=>{
    await tx`update products set stock=stock-1 where id='product_sellerA'`
    await tx`insert into orders(id,buyer_id,email,access_key,contact,address,items_cents,shipping_cents,tax_cents,total_cents,payment,created_at)
      select ${old},buyer_id,email,${randomUUID()},contact,address,items_cents,shipping_cents,tax_cents,total_cents,${payment},${new Date(Date.now()-(stale?24*3600000:1000))} from orders where id=${id}`
    await tx`insert into vendor_orders(id,order_id,shop_id,items,delivery,processing_days,subtotal_cents,shipping_cents,tax_cents,platform_fee_cents,payout_cents,status,history)
      select ${old+'-1'},${old},shop_id,items,delivery,processing_days,subtotal_cents,shipping_cents,tax_cents,platform_fee_cents,payout_cents,status,history from vendor_orders where order_id=${id}`
   });return old
  }
  current='unlinked legacy recovery retains original v1 body key and header behavior'
  const old=await legacy(),start=requests.length,resumed=await call('/api/orders/'+old+'/payment','POST',{});assert.equal(resumed.status,200);const req=requests[start];assert.equal(req.key,'vb-order-'+old+'-payment-v1');assert.equal(req.version,undefined);assert.equal(new URLSearchParams(req.body).get('automatic_payment_methods[enabled]'),'true');check()
  current='linked legacy processing remains uncertain with reservation preserved'
  const oldPi=provider.get('vb-order-'+old+'-payment-v1');oldPi.status='processing';const stock=(await sql`select stock from products where id='product_sellerA'`)[0].stock,n=requests.length
  const processing=await call('/api/orders/'+old+'/payment','POST',{});assert.equal(processing.status,200);assert.equal(processing.json.data.payment.status,'processing');assert(requests.slice(n).every(r=>r.method==='GET'));assert.equal((await sql`select stock from products where id='product_sellerA'`)[0].stock,stock);check()
  current='signed method mismatch rolls back and duplicate card success settles once'
  const pi=provider.get('vb-order-'+id+'-payment-v2-card'),event={id:'evt_pgfixture',type:'payment_intent.succeeded',livemode:false,data:{object:{...pi,status:'succeeded',latest_charge:'ch_pgfixture',amount_received:pi.amount,payment_method_types:['us_bank_account']}}}
  const webhook=async()=>{const raw=JSON.stringify(event),t=Math.floor(Date.now()/1000),sig=createHmac('sha256',env.stripeWebhookSecret).update(t+'.'+raw).digest('hex');const r=await fetch(api+'/api/webhooks/stripe',{method:'POST',headers:{'Content-Type':'application/json','Stripe-Signature':'t='+t+',v1='+sig},body:raw});return r.status}
  assert.equal(await webhook(),409);assert.equal((await sql`select count(*)::int as n from stripe_webhook_events where event_id='evt_pgfixture'`)[0].n,0)
  event.data.object.payment_method_types=['card'];assert.equal(await webhook(),201);assert.equal(await webhook(),201);assert.equal((await sql`select payment->>'status' as status from orders where id=${id}`)[0].status,'paid');assert.equal((await sql`select count(*)::int as n from stripe_webhook_events where event_id='evt_pgfixture'`)[0].n,1);check()
  current='stale unlinked legacy attempt cannot create a replacement'
  const stale=await legacy(true),count=requests.length,held=(await sql`select stock from products where id='product_sellerA'`)[0].stock
  assert.equal((await call('/api/orders/'+stale+'/payment','POST',{})).status,409);assert.equal(requests.length,count);assert.equal((await sql`select stock from products where id='product_sellerA'`)[0].stock,held);check()
  current='P1 synthetic fixture preparation'
  // P1: prepare only synthetic paid/refund/transfer fixtures while the local bundle is valid.
  const {SqlPaymentTransaction,paymentStore}=await import('../src/lib/payment-store')
  const {enqueueSellerTransfer,processSellerTransfer}=await import('../src/lib/transfers')
  const {createRefundService}=await import('../src/lib/refunds')
  const refundService=createRefundService(paymentStore)
  const sellerToken=await signAccess('mvp_sellerA'),adminToken=await signAccess('mvp_superAdmin')
  const originalVendor=(await sql`select id from vendor_orders where order_id=${id}`)[0].id
  const asUser=async(auth:string,path:string,method:string,data:any)=>{const r=await fetch(api+path,{method,headers:{Authorization:'Bearer '+auth,'Content-Type':'application/json'},body:JSON.stringify(data)});return {status:r.status,json:await r.json() as any}}
  assert.equal((await asUser(sellerToken,'/api/seller/orders/'+originalVendor,'PATCH',{status:'shipped',carrier:'USPS',tracking:'SYNTHETIC-P1'})).status,200)
  const pendingTransfer=await legacy(),pendingRefund=await legacy()
  for(const item of [pendingTransfer,pendingRefund])await sql`update orders set payment=${{provider:'stripe',status:'paid',intentId:'pi_p1fixture'+randomUUID().replaceAll('-',''),chargeId:'ch_p1fixture'+randomUUID().replaceAll('-','')}} where id=${item}`
  await sql`update vendor_orders set status='delivered' where order_id=${pendingTransfer}`
  await sql`update payout_accounts set status='active',stripe_account_id='acct_p1connect' where shop_id='shop_sellerA'`
  await sql.begin(async(tx:any)=>{const financial=new SqlPaymentTransaction(tx),parent=await financial.lockOrder(pendingTransfer),vendor=await financial.lockVendorOrder(pendingTransfer+'-1');await enqueueSellerTransfer(financial,vendor,parent.payment)})
  const pendingMarker={key:'vb-refund-test-'+randomUUID(),vendorOrderId:pendingRefund+'-1',amountCents:100,kind:'admin',reason:'Synthetic P1',actor:'synthetic',at:new Date(Date.now()-180000).toISOString()}
  await sql`update orders set payment=payment||${{pendingRefund:pendingMarker}}::jsonb where id=${pendingRefund}`
  // Snapshot full business rows, including operation leases/attempt counters and internal payment JSON.
  const snapshot=async()=>({
   orders:await sql`select * from orders order by id`,stock:await sql`select id,stock,variants,updated_at from products order by id`,
   vendors:await sql`select * from vendor_orders order by id`,refunds:await sql`select * from refunds order by id`,
   transfers:await sql`select * from seller_transfer_operations order by vendor_order_id`,audit:await sql`select * from audit_log order by id`,
   receipts:await sql`select * from stripe_webhook_events order by event_id`,accounts:await sql`select * from payout_accounts order by shop_id`})
  const {createHash}=await import('node:crypto'),fingerprint=(v:any)=>createHash('sha256').update(JSON.stringify(v)).digest('hex')
  const goodBundle={stripeSecretKey:env.stripeSecretKey,stripeWebhookSecret:env.stripeWebhookSecret,stripeTestPublishableKey:env.stripeTestPublishableKey,stripeTestAccountId:env.stripeTestAccountId,stripeTestCredentialDigest:env.stripeTestCredentialDigest}
  const invalidBundles=[['wrong digest',{stripeTestCredentialDigest:'0'.repeat(64)}],['missing publishable key',{stripeTestPublishableKey:''}],['mismatched account',{stripeTestAccountId:'acct_unapproved'}],['changed webhook secret',{stripeWebhookSecret:'whsec_unapproved'}]] as const
  const p1Proofs:any[]=[]
  for(const [label,changes]of invalidBundles){
   current='P1 zero mutation and zero Stripe requests: '+label
   Object.assign(env,goodBundle,changes);const beforeState=await snapshot(),beforeRequests=requests.length
   const denied=await call('/api/orders','POST',body,randomUUID());assert.equal(denied.status,503);assert.equal(denied.json.error.code,'STRIPE_TEST_CONFIGURATION_REQUIRED')
   const refund=await asUser(adminToken,'/api/admin/orders/'+id+'/refunds','POST',{vendorOrderId:originalVendor,amountCents:100,reason:'Synthetic P1'});assert.equal(refund.status,503);assert.equal(refund.json.error.code,'STRIPE_TEST_CONFIGURATION_REQUIRED')
   const completion=await asUser(sellerToken,'/api/seller/orders/'+originalVendor,'PATCH',{status:'delivered'});assert.equal(completion.status,503);assert.equal(completion.json.error.code,'STRIPE_TEST_CONFIGURATION_REQUIRED')
   await assert.rejects(()=>processSellerTransfer(pendingTransfer+'-1'),(e:any)=>e.status===503&&e.code==='STRIPE_TEST_CONFIGURATION_REQUIRED')
   await assert.rejects(()=>refundService.reconcile(pendingRefund),(e:any)=>e.status===503&&e.code==='STRIPE_TEST_CONFIGURATION_REQUIRED')
   const afterState=await snapshot();assert.deepEqual(afterState,beforeState);assert.equal(requests.length,beforeRequests)
   p1Proofs.push({configuration:label,status:'PASS',beforeSha256:fingerprint(beforeState),afterSha256:fingerprint(afterState),newOrders:0,stockChanges:0,newPendingRefunds:0,newTransferOperations:0,changedExistingOperations:0,newReconciliationHolds:0,providerRequestDelta:0,apiStatuses:[denied.status,refund.status,completion.status]});check()
  }
  Object.assign(env,goodBundle)
  assert.equal(checks.length,12);assert.equal(apiErrors,0);assert.equal(externalAttempts,0)
  writeFileSync(file,JSON.stringify({status:'PASS',passed:12,originalPassed:8,p1Passed:4,p1Proofs,failed:0,skipped:0,checks,realApi:true,realPostgres:true,apiRole:'vb_app',apiErrors,externalAttempts,realProviderCalls:0,syntheticProviderRequests:requests.length,activationEnvironment:false,fixtureActivationOnly:true,apiVersion:STRIPE_API_VERSION},null,2))
 }catch{writeFileSync(file,JSON.stringify({status:'FAIL',passed:checks.length,failed:1,skipped:0,failedCheck:current,apiErrors,externalAttempts,realProviderCalls:0},null,2));throw Error('STRIPE_POSTGRES_FAILED: '+current)}
 finally{if(server)await server.stop(true);if(db)await db.close({timeout:5});globalThis.fetch=native;console.error=priorError}
}
main().catch(e=>{console.log(e.message);process.exitCode=1})