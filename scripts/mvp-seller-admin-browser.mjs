// Mandatory Phase 3: UI writes go through Chrome -> actual API -> restricted PostgreSQL.
import {join} from 'node:path'
import {writeFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'
export const PHASE3_CHECKS=17
export async function sellerAdminAcceptance({context,login,run:record,api,webOrigin,accounts,pageErrors,out,adminPage}){
 const ctx=await context(),s=await ctx.newPage(),a=adminPage
 for(const p of [s]){p.setDefaultTimeout(12000);p.on('pageerror',()=>pageErrors.push('PHASE3_PAGE_ERROR'))}
 let caseIndex=0
 const run=(name,fn)=>record(name,async()=>{caseIndex++;try{await fn()}catch(e){for(const [label,p] of [['seller',s],['admin',a]])await p.screenshot({path:join(out,'phase3-'+caseIndex+'-'+label+'.png'),fullPage:true}).catch(()=>{});throw e}})
 const name='Browser Maker '+Date.now(),email='browser-'+Date.now()+'@mvp.example.test',password='Local1-BrowserSynthetic'
 let sellerToken,shop,product,shipping,pickup,buyerToken,thread,shippingOrder
 const request=async(token,path,body,method='GET',headers={})=>{
  const r=await fetch(api+path,{method,redirect:'error',headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{}),...headers},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)})
  const b=await r.json();return {status:r.status,data:b.data,error:b.error}
 }
 const auth=async account=>{const r=await request(null,'/api/auth/login',account,'POST');assert.equal(r.status,200,'SYNTHETIC_AUTH_STATUS_'+r.status);assert(r.data.accessToken);return r.data.accessToken}
 const response=(p,path,method)=>p.waitForResponse(r=>new URL(r.url()).pathname===path&&r.request().method()===method)
 const click=async(p,label)=>p.getByRole('button',{name:label,exact:true}).first().click()
 const save=async(p,path,method,label)=>{const pending=response(p,path,method);await click(p,label);const r=await pending;assert(r.ok(),'REAL_WRITE_STATUS_'+r.status());return (await r.json()).data}
 const durable=async(p,path,label,value)=>{await p.reload();assert.equal(await p.getByLabel(label,{exact:true}).inputValue(),value)}
 await run('P3 seller registration/application rejects invalid form then creates pending booth',async()=>{
  await s.goto(webOrigin+'/sell');await click(s,'Open Your Shop');await s.locator('.vb-form-error[role=alert]').first().waitFor()
  await s.getByLabel('Shop name',{exact:true}).fill(name);await s.getByLabel('What do you make?').selectOption({label:'Home & living'})
  await s.getByLabel('City',{exact:true}).fill('Richmond');await s.getByRole('combobox',{name:/^State/}).selectOption('VA')
  await s.getByLabel('Your name',{exact:true}).fill('Synthetic Browser Maker');await s.getByLabel('Email',{exact:true}).fill(email);await s.getByLabel('Password',{exact:true}).fill(password);await s.getByRole('checkbox').check()
  const data=await save(s,'/api/seller/applications','POST','Open Your Shop');sellerToken=data.accessToken;assert.equal(data.user.role,'seller');await s.waitForURL('**/studio?welcome=1')
  shop=(await request(sellerToken,'/api/seller/shop')).data;assert.equal(shop.status,'pending')
  assert.equal((await request(null,'/api/shops/'+shop.slug)).status,404)
 })
 await run('P3 seller verification submits real form and survives reload',async()=>{
  await s.goto(webOrigin+'/studio/verification');await s.getByLabel('Legal name',{exact:true}).fill('Synthetic Browser Maker');await s.getByLabel('Phone',{exact:true}).fill('2025550100')
  await s.getByLabel('Business address',{exact:true}).fill('1 Fixture Street');await s.getByLabel('City',{exact:true}).fill('Richmond');await s.getByRole('combobox',{name:/^State/}).selectOption('VA');await s.getByLabel('ZIP',{exact:true}).fill('23219')
  await s.getByRole('checkbox').last().check();await save(s,'/api/seller/verification','PUT','Submit for verification');await s.reload();await s.getByText('Submitted',{exact:true}).waitFor()
 })
 await run('P3 booth write failure keeps input and retry persists edit',async()=>{
  await s.goto(webOrigin+'/studio/booth');await s.getByLabel('Tagline',{exact:true}).fill('Browser tested handmade goods')
  const pattern='**/api/seller/shop';let fail=true,release;const hold=new Promise(r=>release=r);await s.route(pattern,async r=>{if(r.request().method()==='PUT'){if(fail)return r.abort('connectionfailed');await hold}return r.continue()})
  try{await click(s,'Save booth');await s.locator('.vb-form-error[role=alert]').first().waitFor();assert.equal(await s.getByLabel('Tagline',{exact:true}).inputValue(),'Browser tested handmade goods');fail=false;const saving=save(s,'/api/seller/shop','PUT','Save booth');await s.getByRole('button',{name:/^Saving/}).first().waitFor();assert(await s.getByRole('button',{name:/^Saving/}).first().isDisabled());release();await saving}finally{release();await s.unroute(pattern)}
  await durable(s,'/studio/booth','Tagline','Browser tested handmade goods')
 })

 await run('P3 admin approval dialog publishes booth and verifies seller',async()=>{
  await a.goto(webOrigin+'/admin/sellers');await a.getByRole('row').filter({hasText:name}).getByRole('button',{name:/Review/}).click();await a.getByRole('dialog').getByRole('button',{name:'Approve',exact:true}).click()
  const approval=response(a,'/api/admin/sellers/'+shop.id,'PATCH');await click(a,'Approve');const approved=await approval;assert(approved.ok(),'REAL_WRITE_STATUS_'+approved.status())
  assert.match(String(approved.request().postDataJSON()?.verificationDigest??''),/^[0-9a-f]{64}$/,'APPROVAL_MUST_SEND_VERIFICATION_DIGEST');await a.getByRole('alertdialog').waitFor({state:'hidden'})
  assert.equal((await request(null,'/api/shops/'+shop.slug)).status,200);await s.goto(webOrigin+'/studio/verification');await s.getByText('Verified',{exact:true}).waitFor()
 })
 await run('P3 product validation rejects empty fields and real upload creates listing',async()=>{
  await s.goto(webOrigin+'/studio/products/new');await click(s,'Publish product');await s.locator('.vb-form-error[role=alert]').first().waitFor();assert(await s.locator('[aria-invalid=true]').count()>0);await s.waitForFunction(()=>document.activeElement?.matches('input[aria-invalid=true]'))
  await s.getByLabel('Title (required)',{exact:true}).fill('Browser Synthetic Bowl');await s.getByLabel('Category (required)',{exact:true}).selectOption('test-goods');await s.getByLabel('Price (required)',{exact:true}).fill('24.00');await s.getByLabel('Quantity in stock',{exact:true}).fill('10')
  assert.equal(await s.getByLabel('Title (required)',{exact:true}).inputValue(),'Browser Synthetic Bowl');assert.equal(await s.getByLabel('Price (required)',{exact:true}).inputValue(),'24.00');const upload=response(s,'/api/media','POST');await s.locator('input[type=file][accept="image/jpeg,image/png,image/webp"]').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jXioAAAAASUVORK5CYII=','base64')});const uploaded=await upload;assert(uploaded.ok());const media=(await uploaded.json()).data;assert.equal(new URL(media.url).origin,api);const image=await fetch(media.url,{redirect:'error'});assert.equal(image.status,200);assert.equal((await image.arrayBuffer()).byteLength,68);await s.getByAltText('Photo 1, main photo').waitFor()
  product=await save(s,'/api/seller/products','POST','Publish product');await s.waitForURL('**/studio/products/'+product.id+'?saved=1');assert.equal((await request(null,'/api/products/'+product.slug)).status,200)
 })
 await run('P3 product edit persists dollars/cents and archive hides from buyers',async()=>{
  await s.getByLabel('Price (required)',{exact:true}).fill('25.50');product=await save(s,'/api/seller/products/'+product.id,'PUT','Save changes');assert.equal(product.priceCents,2550)
  await durable(s,'','Price (required)','25.50');buyerToken=await auth(accounts.buyerA);shippingOrder=await request(buyerToken,'/api/orders',{items:[{productId:product.id,quantity:1}],contact:{email:accounts.buyerA.email,fullName:'Synthetic Buyer'},address:{line1:'1 Fixture Street',city:'Richmond',state:'VA',zip:'23219'},delivery:{[shop.id]:'ship'}},'POST',{'Idempotency-Key':crypto.randomUUID()});assert.equal(shippingOrder.status,201);await s.goto(webOrigin+'/studio/products');await s.getByRole('row').filter({hasText:'Browser Synthetic Bowl'}).getByRole('button',{name:'Delete Browser Synthetic Bowl'}).click()
  const archived=await save(s,'/api/seller/products/'+product.id,'DELETE','Delete');assert.equal(archived.archived,true);assert.equal((await request(null,'/api/products/'+product.slug)).status,404)
 })
 await run('P3 seller restores legitimate archived listing',async()=>{
  await s.goto(webOrigin+'/studio/products/'+product.id);await s.getByRole('radio',{name:/Published/}).check();product=await save(s,'/api/seller/products/'+product.id,'PUT','Save changes');assert.equal(product.status,'published');assert.equal((await request(null,'/api/products/'+product.slug)).status,200)
 })
 await run('P3 admin removal requires reason and retries after network failure',async()=>{
  await a.goto(webOrigin+'/admin/products');await a.getByRole('row').filter({hasText:'Browser Synthetic Bowl'}).getByRole('button',{name:/Remove/}).click();await click(a,'Remove listing');await a.getByRole('alert').first().waitFor()
  await a.getByLabel('Reason (required)').selectOption({index:1});let fail=true;const pattern='**/api/admin/products/'+product.id
  await a.route(pattern,r=>fail?r.abort('connectionfailed'):r.continue())
  try{await click(a,'Remove listing');await a.locator('.vb-form-error[role=alert]').waitFor();fail=false;await save(a,'/api/admin/products/'+product.id,'PATCH','Remove listing')}finally{await a.unroute(pattern)}
  await a.getByRole('alertdialog').waitFor({state:'hidden'});assert.equal((await request(null,'/api/products/'+product.slug)).status,404)
 })
 await run('P3 admin-removed listing disables publishing and server rejects seller save/archive',async()=>{
  await s.goto(webOrigin+'/studio/products/'+product.id);assert(await s.getByRole('radio',{name:/Published/}).isDisabled());await s.getByLabel('Title (required)',{exact:true}).fill('Attempted restore')
  const pending=response(s,'/api/seller/products/'+product.id,'PUT');await click(s,'Save changes');assert.equal((await pending).status(),409);await s.locator('.vb-form-error[role=alert]').first().waitFor()
  assert.equal((await request(sellerToken,'/api/seller/products/'+product.id,undefined,'DELETE')).status,409);assert.equal((await request(null,'/api/products/'+product.slug)).status,404)
 })
 await run('P3 admin restore returns listing to public catalog',async()=>{
  await a.goto(webOrigin+'/admin/products');await a.getByRole('button',{name:/^Removed/}).click();await a.getByRole('row').filter({hasText:'Browser Synthetic Bowl'}).getByRole('button',{name:/Restore/}).click();await save(a,'/api/admin/products/'+product.id,'PATCH','Restore listing');assert.equal((await request(null,'/api/products/'+product.slug)).status,200)
 })
 await run('P3 admin rejects second application only with persisted reason',async()=>{
  // Every invalid response is awaited before filling/retrying. Scope Reject to the top dialog.
  // Repeating the complete real write flow stresses the prior intermittent 422 without skipping it.
  const trace=[]
  for(let attempt=0;attempt<3;attempt++){
   const rc=await context(),rp=await rc.newPage();rp.setDefaultTimeout(12000)
   const rejectedName=name+' Rejected '+attempt,reason='Synthetic review: incomplete maker details '+attempt
   try{
    await rp.goto(webOrigin+'/sell')
    await rp.getByLabel('Your name',{exact:true}).fill('Synthetic Rejected Maker')
    await rp.getByLabel('Email',{exact:true}).fill('rejected-'+attempt+'-'+email)
    await rp.getByLabel('Password',{exact:true}).fill(password)
    await rp.getByLabel('Shop name',{exact:true}).fill(rejectedName)
    await rp.getByLabel('What do you make?').selectOption({label:'Home & living'})
    await rp.getByLabel('City',{exact:true}).fill('Richmond')
    await rp.getByRole('combobox',{name:/^State/}).selectOption('VA')
    await rp.getByRole('checkbox').check()
    const applied=await save(rp,'/api/seller/applications','POST','Open Your Shop'),path='/api/admin/sellers/'+applied.user.shopId
    await a.goto(webOrigin+'/admin/sellers')
    await a.getByRole('row').filter({hasText:rejectedName}).getByRole('button',{name:/Review/}).click()
    await a.getByRole('dialog').getByRole('button',{name:'Reject',exact:true}).click()
    const modal=a.getByRole('alertdialog'),invalid=response(a,path,'PATCH')
    await modal.getByRole('button',{name:'Reject',exact:true}).click()
    const denied=await invalid,deniedBody=await denied.json()
    assert.equal(denied.status(),422)
    assert(deniedBody.error.details.some(d=>d.field==='reason'))
    await modal.getByRole('alert').first().waitFor()
    await modal.getByLabel('Reason (required)').fill(reason)
    assert.equal(await modal.getByLabel('Reason (required)').inputValue(),reason)
    const valid=response(a,path,'PATCH')
    await modal.getByRole('button',{name:'Reject',exact:true}).click()
    const written=await valid,submitted=written.request().postDataJSON()
    trace.push({attempt,invalidStatus:denied.status(),validStatus:written.status(),submittedReason:submitted.reason,expectedReason:reason})
    writeFileSync(join(out,'seller-rejection-http-trace.json'),JSON.stringify(trace,null,2))
    assert.equal(submitted.status,'rejected');assert.equal(submitted.reason,reason);assert.equal(written.status(),200)
    const persisted=await request(applied.accessToken,'/api/seller/shop')
    assert.equal(persisted.status,200);assert.equal(persisted.data.status,'rejected');assert.equal(persisted.data.statusReason,reason)
    await rp.goto(webOrigin+'/studio/booth')
    await rp.getByText('Not approved',{exact:true}).first().waitFor()
    await rp.getByText('Reason: '+reason,{exact:false}).waitFor()
   }finally{await rc.close()}
  }
 })
 // Synthetic order/message setup uses the actual API, never browser network fulfillment or fixture DDL.
 buyerToken ||= await auth(accounts.buyerA)
 const body={items:[{productId:product.id,quantity:1}],contact:{email:accounts.buyerA.email,fullName:'Synthetic Buyer'},address:{line1:'1 Fixture Street',city:'Richmond',state:'VA',zip:'23219'},delivery:{[shop.id]:'ship'}}
 await run('P3 fulfillment validates tracking then persists manual shipped/delivered states',async()=>{
  const order=shippingOrder;assert.equal(order.status,201);shipping=order.data.order.vendorOrders[0]
  await s.goto(webOrigin+'/studio/orders');const card=s.getByRole('article').filter({has:s.getByRole('heading',{name:shipping.id,exact:true})});await card.waitFor()
  const invalid=response(s,'/api/seller/orders/'+shipping.id,'PATCH');await card.getByRole('button',{name:'Mark as shipped'}).click();assert.equal((await invalid).status(),422);await card.getByLabel('Tracking number').getAttribute('aria-invalid').then(v=>assert.equal(v,'true'));assert.equal((await request(sellerToken,'/api/seller/orders')).data.find(v=>v.id===shipping.id).status,'awaiting_shipment')
  await card.getByLabel('Carrier',{exact:true}).selectOption('USPS');await card.getByLabel('Tracking number',{exact:true}).fill('SYNTHETICBROWSER123')
  const pending=response(s,'/api/seller/orders/'+shipping.id,'PATCH');await card.getByRole('button',{name:'Mark as shipped'}).click();assert((await pending).ok());await s.getByRole('button',{name:/^Shipped/}).click()
  const shipped=s.getByRole('article').filter({hasText:shipping.id});await shipped.getByRole('button',{name:'Mark as delivered'}).click();await s.getByRole('button',{name:/^Completed/}).click();await s.reload();await s.getByRole('button',{name:/^Completed/}).click();await s.getByRole('article').filter({hasText:shipping.id}).getByText('Delivered',{exact:true}).waitFor()
  assert.equal((await request(buyerToken,'/api/orders/'+order.data.order.id)).data.vendorOrders[0].tracking,'SYNTHETICBROWSER123')
 })
 await run('P3 pickup UI progresses ready then picked up without shipping',async()=>{
  await s.goto(webOrigin+'/studio/shipping');await s.getByRole('checkbox',{name:/^Offer free local pickup/}).check();await save(s,'/api/seller/shipping','PUT','Save shipping');assert.equal((await request(sellerToken,'/api/seller/shipping')).data.pickup,true);
  const order=await request(buyerToken,'/api/orders',{...body,delivery:{[shop.id]:'pickup'}},'POST',{'Idempotency-Key':crypto.randomUUID()});assert.equal(order.status,201);assert.equal(order.data.order.shippingCents,0);pickup=order.data.order.vendorOrders[0]
  await s.goto(webOrigin+'/studio/orders');const card=s.getByRole('article').filter({hasText:pickup.id});assert.equal(await card.getByLabel('Tracking number').count(),0)
  let pending=response(s,'/api/seller/orders/'+pickup.id,'PATCH');await card.getByRole('button',{name:'Ready for pickup',exact:true}).click();assert((await pending).ok());pending=response(s,'/api/seller/orders/'+pickup.id,'PATCH');await card.getByRole('button',{name:'Mark as picked up'}).click();assert((await pending).ok());assert.equal((await request(sellerToken,'/api/seller/orders')).data.find(v=>v.id===pickup.id).status,'picked_up')
 })
 await run('P3 seller reply rejects oversized body and valid retry survives reload',async()=>{
  const created=await request(buyerToken,'/api/messages',{shopId:shop.id,productId:product.id,body:'Synthetic browser question'},'POST');assert(created.status<300);thread=created.data
  await s.goto(webOrigin+'/studio/messages');await s.locator('.vb-thread-head').filter({hasText:'Browser Synthetic Bowl'}).click();await s.getByLabel('Reply',{exact:true}).fill('x'.repeat(2001));let pending=response(s,'/api/messages/threads/'+thread.id,'POST');await click(s,'Send');assert.equal((await pending).status(),422);await s.locator('.vb-form-error[role=alert]').first().waitFor()
  await s.getByLabel('Reply',{exact:true}).fill('Synthetic browser reply');await save(s,'/api/messages/threads/'+thread.id,'POST','Send');await s.reload();await s.locator('.vb-thread-head').filter({hasText:'Browser Synthetic Bowl'}).click();await s.locator('.vb-msg').filter({hasText:'Synthetic browser reply'}).waitFor();assert((await request(buyerToken,'/api/messages/threads')).data.find(t=>t.id===thread.id).messages.some(m=>m.body==='Synthetic browser reply'))
 })
 await run('P3 support role exposes read-only seller details and rejects direct writes',async()=>{
  const sc=await context(),p=await sc.newPage();p.setDefaultTimeout(12000)
  try{const signed=response(p,'/api/auth/login','POST');await login(p,accounts.support);const token=(await(await signed).json()).data.accessToken;await p.goto(webOrigin+'/admin/sellers?status=all');await p.getByRole('row').filter({hasText:name,hasNotText:'Rejected'}).getByRole('button',{name:/Details/}).click();await p.getByText('Your role can view sellers but not change them.').waitFor();assert.equal(await p.getByRole('button',{name:'Suspend',exact:true}).count(),0)
   assert.equal((await request(token,'/api/admin/sellers/'+shop.id,{status:'suspended',reason:'Synthetic forbidden'},'PATCH')).status,403);assert.equal((await request(sellerToken,'/api/admin/orders')).status,403)
  }finally{await sc.close()}
 })
 await run('P3 seller loading gate and retry require actual API response',async()=>{
  await s.goto(webOrigin+'/studio/booth');await s.getByRole('heading',{name:'Your Booth',exact:true}).waitFor();let release;const held=new Promise(r=>release=r),pattern='**/api/seller/products'
  await s.route(pattern,async r=>{await held;return r.continue()})
  try{await s.goto(webOrigin+'/studio/products');await s.getByRole('heading',{name:'Products',exact:true}).waitFor();await s.locator('.vb-app-loading').waitFor();assert.equal(await s.getByText('No products yet',{exact:true}).count(),0);release();await s.getByRole('link',{name:'Browser Synthetic Bowl',exact:true}).first().waitFor()}finally{release();await s.unroute(pattern)}
 })
 await run('P3 admin order detail preserves uncertain payment review presentation',async()=>{
  await a.goto(webOrigin+'/admin/orders');await a.getByRole('row').filter({hasText:'MVP-REVIEW'}).getByRole('button',{name:/View/}).click();const panel=a.getByRole('dialog');await panel.getByText('Needs payment review',{exact:true}).waitFor();assert(!(await panel.innerText()).includes('Checkout expired'));assert(!(await panel.innerText()).includes('Payment failed'))
 })
 await ctx.close()
}
