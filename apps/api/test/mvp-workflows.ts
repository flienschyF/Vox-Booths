// Phase 2: actual frontend HTTP adapter -> real API -> disposable PostgreSQL.
import {readFileSync,writeFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {assertLocalApi} from '../../../scripts/mvp-gate-policy.mjs'
async function main(){
 const c=JSON.parse(readFileSync(process.argv[2],'utf8')),ready=JSON.parse(readFileSync(c.readyFile,'utf8')),api=assertLocalApi(process.env.NEXT_PUBLIC_API_URL!)
 if(ready.run!==c.run||ready.url!==api||process.env.NODE_ENV!=='test')throw Error('WORKFLOW_PREREQUISITE')
 const accounts=JSON.parse(readFileSync(c.accountsFile,'utf8')),native=globalThis.fetch,checks:string[]=[]
 let current='prerequisites',outbound=0
 globalThis.fetch=(async(input:any,init:any)=>{if(new URL(String(input)).origin!==api){outbound++;throw Error('EXTERNAL_FORBIDDEN')}return native(input,{...init,redirect:'error'})}) as any
 const check=()=>{checks.push(current);console.log('PASS '+current)}
 try{
  const {httpApi:client}=await import('../../web/src/api/http.js'),{tokenStore}=await import('../../web/src/api/client.js')
  current='account registration and login use real session contracts'
  const email='new-buyer-'+c.run+'@mvp.example.test',password='Local1-'+crypto.randomUUID()
  const registered=await client.auth.register({email,password,fullName:'Synthetic Phase Two'})
  assert.equal(registered.role,'buyer');assert(tokenStore.get())
  assert.equal((await client.auth.login({email,password})).id,registered.id)
  assert.deepEqual(await client.orders.list(),[]);check()
  current='seller application promotes buyer and remains privately pending'
  const applied=await client.seller.apply({shopName:'Phase Two '+c.run.slice(0,8),category:'test-goods',city:'Richmond',state:'VA'})
  assert.equal(applied.user.id,registered.id);assert.equal(applied.user.role,'seller')
  tokenStore.set(applied.accessToken);const sellerToken=tokenStore.get(),shop=await client.seller.shop()
  assert.equal(shop.status,'pending');await assert.rejects(client.catalog.shop(shop.slug),(e:any)=>e.status===404);check()
  current='booth details and verification submit through existing contracts'
  const updated=await client.seller.updateShop({tagline:'Synthetic handmade goods',story:'A synthetic maker story.',city:'Richmond',state:'VA',brandColor:'#175A8A',website:'',instagram:''})
  assert.equal(updated.tagline,'Synthetic handmade goods')
  assert.equal((await client.seller.submitVerification({businessType:'individual',legalName:'Synthetic Maker',phone:'2025550100',addressLine1:'1 Fixture Street',city:'Richmond',state:'VA',zip:'23219',homeBased:true,agreement:true})).status,'submitted');check()
  current='pending maker can create a draft that is not publicly visible'
  let product=await client.seller.saveProduct({title:'Phase Two Synthetic Bowl',category:'test-goods',description:'Synthetic acceptance product.',materials:'Synthetic clay',priceCents:2300,stock:8,images:['http://127.0.0.1:1/synthetic.jpg'],status:'draft'})
  await assert.rejects(client.catalog.product(product.slug),(e:any)=>e.status===404);check()
  current='admin approval publishes booth while product stays a draft'
  await client.auth.login(accounts.superAdmin);const adminToken=tokenStore.get()
  assert.equal((await client.admin.reviewSeller(shop.id,{status:'approved'})).status,'approved')
  assert.equal((await client.catalog.shop(shop.slug)).shop.status,'approved')
  await assert.rejects(client.catalog.product(product.slug),(e:any)=>e.status===404);check()
  current='seller publishes and edits product with server version protection'
  tokenStore.set(sellerToken)
  const edit=(p:any,extra:any={})=>({...p,updatedAt:p.updatedAt,madeToOrder:false,...extra})
  product=await client.seller.saveProduct(edit(product,{status:'published'}))
  assert.equal((await client.catalog.product(product.slug)).product.id,product.id)
  const original=product;product=await client.seller.saveProduct(edit(product,{title:'Updated Synthetic Bowl'}))
  await assert.rejects(client.seller.saveProduct(edit(original)),(e:any)=>e.status===409&&e.code==='PRODUCT_CHANGED');check()
  current='moderation blocks seller bypass and enforces admin write permissions'
  await client.auth.login(accounts.support)
  await assert.rejects(client.admin.moderateProduct(product.id,{status:'removed',reason:'Fixture moderation'}),(e:any)=>e.status===403)
  tokenStore.set(adminToken);await client.admin.moderateProduct(product.id,{status:'removed',reason:'Fixture moderation'})
  await assert.rejects(client.catalog.product(product.slug),(e:any)=>e.status===404)
  tokenStore.set(sellerToken);await assert.rejects(client.seller.saveProduct(edit(product)),(e:any)=>e.code==='REMOVED')
  tokenStore.set(adminToken);await client.admin.moderateProduct(product.id,{status:'published'});check()
  current='flat shipping and pickup settings drive authoritative quotes'
  tokenStore.set(sellerToken);await client.seller.updateShipping({flatRateCents:400,freeOverCents:null,pickup:true,processingDays:[2,4]})
  await client.auth.login(accounts.buyerA);const buyerToken=tokenStore.get()
  const request={items:[{productId:product.id,quantity:1}],contact:{email:accounts.buyerA.email,fullName:'Synthetic Buyer'},address:{line1:'1 Fixture Street',city:'Richmond',state:'VA',zip:'23219'},delivery:{[shop.id]:'ship'}}
  assert.equal((await client.checkout.quote({items:request.items,delivery:request.delivery,destination:request.address})).shippingCents,400)
  const order=await client.orders.create(request,crypto.randomUUID());assert.equal(order.payment.mode,'none');check()
  current='seller shipping transitions require tracking and reject invalid jumps'
  tokenStore.set(sellerToken);const vendor=order.order.vendorOrders[0]
  await assert.rejects(client.seller.updateOrder(vendor.id,{status:'delivered'}),(e:any)=>e.code==='INVALID_TRANSITION')
  await assert.rejects(client.seller.updateOrder(vendor.id,{status:'shipped'}),(e:any)=>e.status===422)
  assert.equal((await client.seller.updateOrder(vendor.id,{status:'shipped',carrier:'USPS',tracking:'SYNTHETIC12345'})).status,'shipped')
  assert.equal((await client.seller.updateOrder(vendor.id,{status:'delivered'})).status,'delivered');check()
  current='buyer history shows manual tracking and permits a completed-purchase review'
  tokenStore.set(buyerToken);const history=await client.orders.list(),found=history.find((o:any)=>o.id===order.order.id)
  assert(found);assert.equal(found.vendorOrders[0].tracking,'SYNTHETIC12345');assert.equal(found.vendorOrders[0].status,'delivered')
  await client.reviews.create({vendorOrderId:vendor.id,productId:product.id,rating:5,body:'Synthetic verified review'})
  assert.equal((await client.catalog.product(product.slug)).reviews.length,1);check()
  current='pickup skips shipping charge and follows ready then picked-up transitions'
  const pickup=await client.orders.create({...request,delivery:{[shop.id]:'pickup'}},crypto.randomUUID()),pv=pickup.order.vendorOrders[0]
  assert.equal(pickup.order.shippingCents,0);assert.equal(pv.status,'preparing_pickup')
  tokenStore.set(sellerToken);await assert.rejects(client.seller.updateOrder(pv.id,{status:'picked_up'}),(e:any)=>e.code==='INVALID_TRANSITION')
  await client.seller.updateOrder(pv.id,{status:'ready_for_pickup'});assert.equal((await client.seller.updateOrder(pv.id,{status:'picked_up'})).status,'picked_up');check()
  current='buyer and seller messages persist and remain tenant scoped'
  tokenStore.set(buyerToken);const thread=await client.messages.send({shopId:shop.id,productId:product.id,body:'Synthetic order question'})
  tokenStore.set(sellerToken);assert((await client.messages.threads()).some((t:any)=>t.id===thread.id))
  await client.messages.reply(thread.id,'Synthetic maker reply')
  tokenStore.set(buyerToken);assert((await client.messages.threads()).find((t:any)=>t.id===thread.id).messages.some((m:any)=>m.body==='Synthetic maker reply'));check()
  current='admin sees actual orders, fulfillment history and private audit records'
  tokenStore.set(adminToken);const adminOrder=(await client.admin.orders({q:order.order.id}))[0]
  assert.equal(adminOrder.id,order.order.id);assert.equal(adminOrder.payment.provider,'none');assert.equal(adminOrder.vendorOrders[0].status,'delivered')
  assert((await client.admin.audit()).some((a:any)=>a.action.includes(vendor.id)))
  writeFileSync(c.workflowResult,JSON.stringify({status:'PASS',checks:[...checks,current],passed:checks.length+1,failed:0,skipped:0,externalAttempts:outbound,shopId:shop.id,productSlug:product.slug,orderId:order.order.id}));check()
 }catch{writeFileSync(c.workflowResult,JSON.stringify({status:'FAIL',checks,passed:checks.length,failed:1,failedCheck:current,skipped:0,externalAttempts:outbound}));throw Error('MVP_WORKFLOW_FAILED: '+current)}
 finally{globalThis.fetch=native}
}
main().catch(e=>{console.error(e.message?.startsWith('MVP_WORKFLOW_FAILED:')?e.message:'MVP_WORKFLOW_PREREQUISITE_FAILED');process.exitCode=1})
