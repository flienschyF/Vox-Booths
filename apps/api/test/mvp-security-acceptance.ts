import {SQL} from 'bun'
import {readFileSync,writeFileSync,realpathSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {strict as assert} from 'node:assert'
const c=JSON.parse(readFileSync(process.argv[2],'utf8')),ready=JSON.parse(readFileSync(c.readyFile,'utf8')),api=ready.url,u=new URL(api)
if(u.hostname!=='127.0.0.1'||ready.run!==c.run||new URL(c.adminUrl).hostname!=='127.0.0.1')throw Error('REVIEW_IDENTITY')
const db=new SQL(c.adminUrl,{max:4,connection:{search_path:'pg_catalog,voxbazaar,pg_temp'}}),checks:any[]=[],native=fetch
let externalAttempts=0
globalThis.fetch=(async(input:any,init:any)=>{if(new URL(String(input)).origin!==api){externalAttempts++;throw Error('EXTERNAL_DENIED')}return native(input,{...init,redirect:'error',signal:AbortSignal.timeout(15000)})}) as any
const token=async(sub:string)=>{const h=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),b=Buffer.from(JSON.stringify({sub,exp:Math.floor(Date.now()/1000)+600})).toString('base64url');const key=await crypto.subtle.importKey('raw',new TextEncoder().encode('mvp-local-synthetic-secret-never-production'),{name:'HMAC',hash:'SHA-256'},false,['sign']);return h+'.'+b+'.'+Buffer.from(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(h+'.'+b))).toString('base64url')}
const call=async(path:string,who:string|null='mvp_buyerA',method='GET',body?:any,headers:any={})=>{const r=await fetch(api+path,{method,headers:{...(who?{Authorization:'Bearer '+await token(who)}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)});const text=await r.text();let json:any;try{json=JSON.parse(text)}catch{json={nonJson:true}}return {status:r.status,json,headers:r.headers}}
const probe=async(name:string,fn:()=>Promise<any>)=>{try{const observation=await fn();checks.push({name,status:'PASS',observation});console.log('PASS '+name)}catch(e:any){checks.push({name,status:'FAIL',error:String(e.message).slice(0,350)});console.log('FAIL '+name+': '+String(e.message).split('\n')[0])}}
const edit=(p:any)=>({title:p.title,category:p.category,description:p.description,priceCents:p.price_cents,stock:p.stock,images:p.images,status:'published',updatedAt:new Date(p.updated_at).toISOString()})
async function race(name:string,products:string[]){await probe(name,async()=>{
 const ids=Array.from({length:16},(_,i)=>'mvp_racer_'+i)
 for(const id of ids)await db`insert into users(id,email,password_hash,full_name) values(${id},${id+'@mvp.example.test'},'unused-synthetic-hash','Synthetic Race') on conflict(id) do nothing`
 for(const id of products)await db`insert into products(id,slug,shop_id,title,category,price_cents,stock,status,images) values(${id},${id},${id.endsWith('_b')?'shop_sellerA':'shop_sellerB'},'Synthetic race item','test-goods',1700,1,'published','["http://127.0.0.1:1/race.jpg"]')`
 let release!:()=>void,held!:()=>void;const waiting=new Promise<void>(r=>release=r),ready=new Promise<void>(r=>held=r)
 // Force overlap: KEY SHARE permits FK checks but blocks FOR UPDATE until all requests contend.
 const blocker=db.begin(async tx=>{for(const id of products.slice().sort())await tx`select id from products where id=${id} for key share`;held();await waiting})
 await ready
 const pending=Promise.allSettled(ids.map((id,i)=>call('/api/orders',id,'POST',{items:(i%2?products.slice().reverse():products).map(productId=>({productId,quantity:1})),contact:{email:id+'@mvp.example.test',fullName:'Synthetic Race'},address:{line1:'1 Fixture Street',city:'Richmond',state:'VA',zip:'23219'},delivery:{}},{'Idempotency-Key':crypto.randomUUID()})))
 await new Promise(r=>setTimeout(r,750));release();await blocker
 const settled=await pending;assert(settled.every(r=>r.status==='fulfilled'),'A contender timed out or lost its response')
 const rs=settled.map(r=>(r as PromiseFulfilledResult<any>).value),success=rs.filter(r=>r.status===201),failed=rs.filter(r=>r.status===409)
 assert.equal(success.length,1);assert.equal(failed.length,15)
 const winner=success[0].json.data
 for(const r of failed){assert.deepEqual(Object.keys(r.json),['error']);for(const value of [winner.order.id,winner.accessKey,winner.order.email])assert(!JSON.stringify(r.json).includes(value))}
 for(const id of products){assert.equal((await db`select stock from products where id=${id}`)[0].stock,0);const [line]=await db`select count(*)::int as n,sum(quantity)::int as qty from order_items where product_id=${id}`;assert.equal(line.n,1);assert.equal(line.qty,1)}
 return {contenders:16,orders:1,conflicts:15,products:products.length,negativeStock:false,privateDataLeaks:false,synchronized:true}
})}
const denied=async(path:string,who:string|null,method='GET',body?:any,statuses=[401,403,404])=>{const r=await call(path,who,method,body);assert(statuses.includes(r.status),'unexpected status '+r.status);assert.deepEqual(Object.keys(r.json),['error']);return r.status}
try{
 const [identity]=await db`select current_setting('data_directory') as directory,inet_server_port() as port`;assert.equal(realpathSync(identity.directory),realpathSync(c.data));assert.equal(Number(identity.port),c.pgPort)
 const w=JSON.parse(readFileSync(c.workflowResult,'utf8')),[order]=await db`select * from orders where id=${w.orderId}`,[vo]=await db`select * from vendor_orders where order_id=${order.id}`
 const [pickup]=await db`select * from vendor_orders where shop_id=${w.shopId} and delivery='pickup' and status='picked_up'`
 const [thread]=await db`select * from threads where shop_id=${w.shopId} and messages->0->>'buyerUserId'='mvp_buyerA'`
 const [product]=await db`select * from products where slug=${w.productSlug}`,[owner]=await db`select owner_id from shops where id=${w.shopId}`
 await probe('production migration receipts, runtime role and exact ACL boundaries',async()=>{
  assert.equal((await db`select * from schema_migrations`).length,7)
  const [r]=await db`select rolsuper,rolcreatedb,rolcreaterole,rolbypassrls from pg_roles where rolname='vb_app'`;assert(Object.values(r).every(v=>v===false))
  const [a]=await db`select has_table_privilege('vb_app','voxbazaar.order_items','INSERT') as line_write,has_table_privilege('vb_app','voxbazaar.audit_log','UPDATE') as audit_write,has_column_privilege('vb_app','voxbazaar.products','shop_id','UPDATE') as retenant,has_database_privilege('vb_app',current_database(),'TEMP') as temp,pg_has_role('vb_app','vb_owner','MEMBER') as owner`;assert(Object.values(a).every(v=>v===false));return a
 })
 await probe('restricted SQL rejects negative stock, tenant-column changes and audit rewrites',async()=>{const app=new SQL(c.adminUrl.replace('mvp_fixture_admin@','vb_app@'),{max:1,connection:{search_path:'pg_catalog,voxbazaar,pg_temp'}});try{await assert.rejects(app`update products set stock=-1 where id='product_sellerA'`);await assert.rejects(app`update products set shop_id='shop_sellerB' where id='product_sellerA'`);await assert.rejects(app`update audit_log set action='tamper'`)}finally{await app.close()}})
 await probe('anonymous and buyer cannot access admin orders',async()=>{await denied('/api/admin/orders',null);await denied('/api/admin/orders','mvp_buyerA')})
 await probe('support cannot approve seller or moderate products',async()=>{await denied('/api/admin/sellers/'+w.shopId,'mvp_support','PATCH',{status:'approved'});await denied('/api/admin/products/'+product.id,'mvp_support','PATCH',{status:'removed'})})
 await probe('different buyer cannot read order, recovery metadata or history',async()=>{await denied('/api/orders/'+order.id,'mvp_buyerB');const r=await call('/api/orders','mvp_buyerB');assert.equal(r.status,200);assert(!r.json.data.some((o:any)=>o.id===order.id))})
 await probe('cross-shop product read and mutation are rejected',async()=>{await denied('/api/seller/products/'+product.id,'mvp_sellerB');await denied('/api/seller/products/'+product.id,'mvp_sellerB','PUT',{title:'tamper',updatedAt:product.updated_at})})
 await probe('cross-shop order mutation is rejected without tracking change',async()=>{await denied('/api/seller/orders/'+vo.id,'mvp_sellerB','PATCH',{status:'shipped',carrier:'X',tracking:'TAMPER'});const [r]=await db`select tracking from vendor_orders where id=${vo.id}`;assert.equal(r.tracking,vo.tracking)})
 await probe('unrelated buyer cannot create purchase review',async()=>{await denied('/api/reviews','mvp_buyerB','POST',{vendorOrderId:pickup.id,productId:product.id,rating:5,body:'forged'},[403])})
 await probe('invalid review ratings fail validation before writes',async()=>{await denied('/api/reviews','mvp_buyerA','POST',{vendorOrderId:pickup.id,productId:product.id,rating:6,body:'invalid'},[422])})
 await probe('concurrent verified reviews create one record',async()=>{const rs=await Promise.all(Array.from({length:8},()=>call('/api/reviews','mvp_buyerA','POST',{vendorOrderId:pickup.id,productId:product.id,rating:5,body:'Concurrent synthetic reviewer'})));assert.equal(rs.filter(r=>r.status===201).length,1);assert.equal(rs.filter(r=>r.status===409).length,7);assert.equal((await db`select * from reviews where vendor_order_id=${pickup.id} and product_id=${product.id}`).length,1);return {created:1,conflicts:7}})
 await probe('other buyer and seller cannot read or reply to private thread',async()=>{for(const who of ['mvp_buyerB','mvp_sellerB']){await denied('/api/messages/threads/'+thread.id,who,'POST',{body:'forged'},[403]);const r=await call('/api/messages/threads',who);assert.equal(r.status,200);assert(!r.json.data.some((t:any)=>t.id===thread.id))}})
 await probe('guest email spoof cannot join account-bound conversation',async()=>{const r=await call('/api/messages',null,'POST',{shopId:w.shopId,productId:product.id,email:order.email,body:'Guest spoof fixture'});assert.equal(r.status,201);assert.notEqual(r.json.data.id,thread.id);const r2=await call('/api/messages/threads','mvp_buyerA');assert(!r2.json.data.some((t:any)=>t.id===r.json.data.id));await denied('/api/messages/threads',null)})
 await probe('message product must belong to addressed shop',async()=>{await denied('/api/messages','mvp_buyerA','POST',{shopId:'shop_sellerB',productId:product.id,body:'Wrong shop'},[404])})
 await probe('concurrent conversation replies append without loss',async()=>{const messages=Array.from({length:12},(_,i)=>'reviewer-append-'+i),rs=await Promise.all(messages.map((body,i)=>call('/api/messages/threads/'+thread.id,i%2?'mvp_buyerA':owner.owner_id,'POST',{body})));assert(rs.every(r=>r.status===201));const [r]=await db`select messages from threads where id=${thread.id}`;for(const m of messages)assert.equal(r.messages.filter((x:any)=>x.body===m).length,1)})
 await race('16 different buyers and keys compete for final unit safely',['race_single'])
 await race('opposite-order multi-product carts serialize all product locks',['race_multi_a','race_multi_b'])
 await probe('normalized line items and append-only status history match fulfilled workflow',async()=>{assert((await db`select * from order_items where vendor_order_id=${vo.id}`).length>0);const history=await db`select to_status from order_status_history where vendor_order_id=${vo.id} order by id`;assert.deepEqual(history.map(r=>r.to_status),['awaiting_shipment','shipped','delivered'])})
 await probe('seller cannot bypass admin removal through ordered-product delete/archive',async()=>{
  assert.equal((await call('/api/admin/products/'+product.id,'mvp_superAdmin','PATCH',{status:'removed',reason:'MVP moderation'})).status,200)
  const archived=await call('/api/seller/products/'+product.id,owner.owner_id,'DELETE');assert.equal(archived.status,409);assert.equal(archived.json.error.code,'REMOVED')
  assert.equal((await call('/api/seller/products/'+product.id,owner.owner_id,'PUT',edit(product))).status,409)
  assert.equal((await call('/api/products/'+product.slug,null)).status,404)
  await denied('/api/seller/products/'+product.id,'mvp_sellerB','DELETE',undefined,[404])
 })
 await probe('concurrent staff removal and seller archive preserve removal',async()=>{
  for(let i=0;i<4;i++){
   assert.equal((await call('/api/admin/products/'+product.id,'mvp_superAdmin','PATCH',{status:'published'})).status,200)
   const [moderation,archive]=await Promise.all([call('/api/admin/products/'+product.id,'mvp_superAdmin','PATCH',{status:'removed',reason:'Concurrent moderation'}),call('/api/seller/products/'+product.id,owner.owner_id,'DELETE')])
   assert.equal(moderation.status,200);assert([200,409].includes(archive.status))
   assert.equal((await db`select status from products where id=${product.id}`)[0].status,'removed')
   assert.equal((await call('/api/products/'+product.slug,null)).status,404)
  }
 })
 await probe('staff restore, seller archive/republication and unsold delete remain valid',async()=>{
  assert.equal((await call('/api/admin/products/'+product.id,'mvp_superAdmin','PATCH',{status:'published'})).status,200)
  const archived=await call('/api/seller/products/'+product.id,owner.owner_id,'DELETE');assert.equal(archived.status,200);assert.equal(archived.json.data.archived,true)
  const [p]=await db`select * from products where id=${product.id}`
  assert.equal((await call('/api/seller/products/'+product.id,owner.owner_id,'PUT',edit(p))).status,200)
  assert.equal((await call('/api/products/'+product.slug,null)).status,200)
  const fresh=await call('/api/seller/products',owner.owner_id,'POST',{...edit(p),title:'Synthetic delete '+crypto.randomUUID(),status:'draft'});assert.equal(fresh.status,201)
  const id=fresh.json.data.id
  assert.equal((await call('/api/admin/products/'+id,'mvp_superAdmin','PATCH',{status:'removed',reason:'Unsold removal'})).status,200)
  assert.equal((await call('/api/seller/products/'+id,owner.owner_id,'DELETE')).status,409)
  assert.equal((await call('/api/admin/products/'+id,'mvp_superAdmin','PATCH',{status:'published'})).status,200)
  assert.equal((await call('/api/seller/products/'+id,owner.owner_id,'DELETE')).json.data.deleted,true)
  assert.equal((await db`select id from products where id=${id}`).length,0)
 })
 await probe('conversation replies enforce the initial message length limit',async()=>{const r=await call('/api/messages/threads/'+thread.id,'mvp_buyerA','POST',{body:'x'.repeat(2001)});assert.equal(r.status,422,'oversized reply returned '+r.status)})
 await probe('invalid JSON returns standard error without sensitive data',async()=>{const r=await fetch(api+'/api/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:'{'});assert.equal(r.status,400);assert.equal((await r.json()).error.code,'BAD_JSON')})
 await probe('unknown-origin CORS response does not grant credentials',async()=>{const r=await call('/api/admin/orders',null,'OPTIONS',undefined,{Origin:'https://attacker.invalid','Access-Control-Request-Method':'GET'});assert.equal(r.status,204);assert.equal(r.headers.get('access-control-allow-origin'),null)})
 await probe('cookie refresh/logout reject untrusted origins without consuming the session',async()=>{
  const noCookie=await call('/api/auth/logout',null,'POST',undefined,{Origin:'https://attacker.invalid'});assert.equal(noCookie.status,403);assert.equal(noCookie.headers.get('set-cookie'),null)
  const accounts=JSON.parse(readFileSync(c.accountsFile,'utf8')),login=await call('/api/auth/login',null,'POST',accounts.buyerA);assert.equal(login.status,200)
  const cookie=login.headers.get('set-cookie')!.split(';')[0]
  const bad=await call('/api/auth/refresh',null,'POST',undefined,{Cookie:cookie,Origin:'https://attacker.invalid','Sec-Fetch-Site':'cross-site','Content-Type':'application/json'});assert.equal(bad.status,403);assert.equal(bad.json.error.code,'CSRF_ORIGIN_REJECTED')
  const good=await call('/api/auth/refresh',null,'POST',undefined,{Cookie:cookie,Origin:api});assert.equal(good.status,200)
  const next=good.headers.get('set-cookie')!.split(';')[0]
  assert.equal((await call('/api/auth/logout',null,'POST',undefined,{Cookie:next,Origin:'https://attacker.invalid'})).status,403)
  assert.equal((await call('/api/auth/logout',null,'POST',undefined,{Cookie:next,Origin:api})).status,200)
  assert.equal((await call('/api/auth/refresh',null,'POST',undefined,{Cookie:next,Origin:api})).status,401)
 })
 await probe('missing/null cookie origins fail while explicit native refresh remains supported',async()=>{
  const secret=crypto.randomUUID()+crypto.randomUUID(),id='rt_'+crypto.randomUUID(),digest=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret))).toString('hex')
  await db`insert into refresh_tokens(id,user_id,token_hash,expires_at) values(${id},'mvp_buyerB',${digest},${new Date(Date.now()+3600000)})`
  for(const origin of [undefined,'null']){const headers:any={Cookie:'vb_refresh='+secret};if(origin!==undefined)headers.Origin=origin;assert.equal((await call('/api/auth/refresh',null,'POST',undefined,headers)).status,403)}
  const native=await call('/api/auth/refresh',null,'POST',{refreshToken:secret});assert.equal(native.status,200);assert(native.json.data.refreshToken)
  assert.equal((await call('/api/auth/refresh',null,'POST',{refreshToken:secret})).status,401)
 })
 await probe('malformed cookie returns controlled client error envelope',async()=>{const r=await call('/api/products',null,'GET',undefined,{Cookie:'broken=%ZZ'});assert.equal(r.status,400);assert(r.json.error)})
 await probe('R1 rejects cross-origin body-token media-type variants without session or cookie mutation',async()=>{
  const native=crypto.randomUUID(),browser=crypto.randomUUID(),digest=async(v:string)=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))).toString('hex')
  const nh=await digest(native),bh=await digest(browser)
  for(const [secret,user]of [[nh,'mvp_buyerA'],[bh,'mvp_buyerB']])await db`insert into refresh_tokens(id,user_id,token_hash,expires_at) values(${'rt_'+crypto.randomUUID()},${user},${secret},${new Date(Date.now()+3600000)})`
  for(const type of ['text/plain;application/json','text/plain; application/json','application/x-www-form-urlencoded; application/json','multipart/form-data; application/json','application/jsonx','application/json, text/plain']){
   const r=await call('/api/auth/logout',null,'POST',{refreshToken:native},{Cookie:'vb_refresh='+browser,Origin:'https://attacker.invalid','Content-Type':type})
   assert.equal(r.status,415);assert.equal(r.headers.get('set-cookie'),null);assert.equal(r.json.error.code,'UNSUPPORTED_MEDIA_TYPE')
  }
  for(const origin of ['https://attacker.invalid','null']){
   const r=await call('/api/auth/logout',null,'POST',{refreshToken:native},{Cookie:'vb_refresh='+browser,Origin:origin,'Content-Type':'application/json; charset=utf-8'})
   assert.equal(r.status,403);assert.equal(r.headers.get('set-cookie'),null)
  }
  assert.equal((await db`select count(*)::int as n from refresh_tokens where token_hash in (${nh},${bh}) and revoked_at is null`)[0].n,2)
  const signedOut=await call('/api/auth/logout',null,'POST',{refreshToken:native},{Cookie:'vb_refresh='+browser,'Content-Type':'Application/JSON; charset=utf-8'})
  assert.equal(signedOut.status,200);assert.equal(signedOut.headers.get('set-cookie'),null)
  assert((await db`select revoked_at from refresh_tokens where token_hash=${nh}`)[0].revoked_at)
  assert.equal((await db`select revoked_at from refresh_tokens where token_hash=${bh}`)[0].revoked_at,null)
  const trusted=await call('/api/auth/logout',null,'POST',undefined,{Cookie:'vb_refresh='+browser,Origin:api})
  assert.equal(trusted.status,200);assert(trusted.headers.get('set-cookie')?.includes('Max-Age=0'))
  assert((await db`select revoked_at from refresh_tokens where token_hash=${bh}`)[0].revoked_at)
 })
 await probe('malformed route encoding returns controlled client error envelope',async()=>{const r=await call('/api/products/%ZZ',null);assert.equal(r.status,400);assert(r.json.error)})
}finally{await db.close();const result={status:checks.some(r=>r.status==='FAIL')?'FAIL':'PASS',passed:checks.filter(r=>r.status==='PASS').length,failed:checks.filter(r=>r.status==='FAIL').length,skipped:0,externalAttempts,checks,syntheticJwt:'reviewer-signed fixture users; real API validates JWT and reloads user roles',realMigrations:true};writeFileSync(join(dirname(c.workflowResult),'security-result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));process.exitCode=result.failed?1:0}
