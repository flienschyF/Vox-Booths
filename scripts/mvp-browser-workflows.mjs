import {readFileSync,writeFileSync,openSync,closeSync,existsSync} from 'node:fs'
import {spawn,spawnSync} from 'node:child_process'
import {resolve,join} from 'node:path'
import {createServer} from 'node:net'
import {createServer as createHttpServer} from 'node:http'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {strict as assert} from 'node:assert'
import {sellerAdminAcceptance,PHASE3_CHECKS} from './mvp-seller-admin-browser.mjs'
import {assertLocalApi} from './mvp-gate-policy.mjs'
const root=resolve(import.meta.dirname,'..'),web=join(root,'apps/web'),c=JSON.parse(readFileSync(process.argv[2],'utf8'))
const ready=JSON.parse(readFileSync(c.readyFile,'utf8')),api=assertLocalApi(ready.url),accounts=JSON.parse(readFileSync(c.accountsFile,'utf8'))
if(ready.run!==c.run||!c.phase2)throw Error('BROWSER_GATE_IDENTITY')
const out=resolve(c.browserResult,'..'),checks=[],failures=[],pageErrors=[],providerAttempts=[],httpEvidence=[]
let nextServer,browser,webPort,webOrigin
const nap=ms=>new Promise(r=>setTimeout(r,ms))
async function main(){
 webPort=c.webPort||await new Promise((resolve,reject)=>{const s=createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?reject(e):resolve(p))})});webOrigin='http://127.0.0.1:'+webPort
 const require=createRequire(join(web,'package.json')),next=require.resolve('next/dist/bin/next'),guard=pathToFileURL(join(root,'scripts/mvp-node-network-guard.mjs')).href
 const env={...process.env,NODE_ENV:'production',API_URL:api,NEXT_PUBLIC_API_URL:'',NEXT_PUBLIC_SITE_URL:webOrigin,NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY:'',NEXT_TELEMETRY_DISABLED:'1',MVP_ALLOWED_ORIGINS:JSON.stringify([api,webOrigin])}
 const buildLog=openSync(join(out,'web-build.log'),'w')
 try{const build=spawnSync(process.execPath,['--import',guard,next,'build'],{cwd:web,env,windowsHide:true,stdio:['ignore',buildLog,buildLog],timeout:180000});assert.equal(build.status,0,'PRODUCTION_BUILD_FAILED')}finally{closeSync(buildLog)}
 const log=openSync(join(out,'web-server.log'),'w')
 nextServer=spawn(process.execPath,['--import',guard,next,'start','-H','127.0.0.1','-p',String(webPort)],{cwd:web,env,windowsHide:true,stdio:['ignore',log,log]});closeSync(log)
 let online=false
 for(let i=0;i<150;i++){if(nextServer.exitCode!==null)throw Error('NEXT_START_FAILED');try{const r=await fetch(webOrigin,{signal:AbortSignal.timeout(500)});if(r.ok){online=true;break}}catch{}await nap(100)}
 assert(online,'NEXT_START_TIMEOUT')
 const {chromium}=await import('playwright-core'),chrome='C:/Program Files/Google/Chrome/Application/chrome.exe'
 assert(existsSync(chrome),'INSTALLED_CHROME_REQUIRED')
 browser=await chromium.launch({executablePath:chrome,headless:true,args:['--disable-background-networking','--disable-component-update','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost']})
 const context=async()=>{const ctx=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block'})
  ctx.on('response',r=>{const u=new URL(r.url());if([webOrigin,api].includes(u.origin)&&u.pathname.startsWith('/api/'))httpEvidence.push({method:r.request().method(),path:u.pathname,status:r.status()})})
  await ctx.route('**/*',route=>{const u=new URL(route.request().url());if([webOrigin,api].includes(u.origin))return route.continue()
    if(/stripe|shippo|supabase/i.test(u.hostname))providerAttempts.push(u.hostname)
    return route.abort('blockedbyclient')})
  return ctx}
 const buyer=await context(),page=await buyer.newPage();page.on('pageerror',()=>pageErrors.push('BUYER_PAGE_ERROR'))
 const login=async(p,account)=>{await p.goto(webOrigin+'/login');await p.getByLabel('Email address').fill(account.email);await p.getByLabel('Password',{exact:true}).fill(account.password);await p.getByRole('button',{name:'Sign in',exact:true}).click();await p.waitForURL(url=>!url.pathname.includes('/login'),{timeout:15000})}
 const run=async(name,fn)=>{try{await fn();checks.push(name);console.log('PASS '+name);writeFileSync(join(out,'browser-progress.json'),JSON.stringify({checks,failures}))}catch(e){failures.push(name);console.log('FAIL '+name+': '+String(e.message).split('\n')[0]);writeFileSync(join(out,'browser-progress.json'),JSON.stringify({checks,failures,lastError:String(e.message).slice(0,1500)}));await page.screenshot({path:join(out,'browser-failure-'+failures.length+'.png'),fullPage:true}).catch(()=>{})}}
 await run('browser login cookie restore and actual buyer order history',async()=>{await login(page,accounts.buyerA);await page.goto(webOrigin+'/account');await page.getByRole('heading',{name:'Hi, Synthetic'}).waitFor();await page.locator('a[href^="/orders/"]').first().waitFor();assert(await page.locator('a[href^="/orders/"]').count()>0)})
 await run('inbox network failure is explicit and retry loads real messages',async()=>{
  let fail=true;const pattern='**/api/messages/threads'
  await page.route(pattern,r=>fail?r.abort('connectionfailed'):r.continue())
  try{await page.goto(webOrigin+'/account/messages');await page.locator('.vb-message[role=alert]').waitFor({timeout:6000});assert.equal(await page.getByText('No messages yet',{exact:true}).count(),0)
   fail=false;await page.getByRole('button',{name:'Try again'}).click();await page.locator('.vb-thread-head').first().waitFor()
  }finally{await page.unroute(pattern)}
 })
 await run('makers network failure is explicit and retry loads real shops',async()=>{
  let fail=true;const pattern='**/api/shops*';await page.route(pattern,r=>fail?r.abort('connectionfailed'):r.continue())
  try{await page.goto(webOrigin+'/makers');await page.locator('.vb-message[role=alert]').waitFor({timeout:6000});assert.equal(await page.getByText('No makers here yet',{exact:true}).count(),0)
   fail=false;await page.getByRole('button',{name:'Try again'}).click();await page.getByText('Synthetic sellerA',{exact:true}).first().waitFor()
  }finally{await page.unroute(pattern)}
 })
 await run('local shops and products failures have independent retry states',async()=>{
  let fail=true;const pattern='**/api/*';await page.route(pattern,r=>{const path=new URL(r.request().url()).pathname;return fail&&['/api/shops','/api/products'].includes(path)?r.abort('connectionfailed'):r.continue()})
  try{await page.goto(webOrigin+'/local');await page.locator('.vb-message[role=alert]').first().waitFor({timeout:6000});assert.equal(await page.getByText('No makers in Virginia yet',{exact:true}).count(),0)
   fail=false;for(let i=0;i<2;i++){const retry=page.getByRole('button',{name:'Try again'});if(await retry.count())await retry.first().click()}
   await page.getByText('Synthetic sellerA',{exact:true}).first().waitFor()
  }finally{await page.unroute(pattern)}
 })
 await run('saved product failure remains visible and can retry',async()=>{
  await page.evaluate(()=>localStorage.setItem('voxbazaar-saved-v2',JSON.stringify(['product_sellera'])))
  let fail=true;const pattern='**/api/products/product_sellera';await page.route(pattern,r=>fail?r.abort('connectionfailed'):r.continue())
  try{await page.goto(webOrigin+'/account/saved');await page.locator('.vb-message[role=alert]').waitFor({timeout:6000})
   fail=false;await page.getByRole('button',{name:'Try again'}).click();await page.getByText('Synthetic sellerA',{exact:true}).first().waitFor()
  }finally{await page.unroute(pattern)}
 })
 const admin=await context(),ap=await admin.newPage();ap.on('pageerror',()=>pageErrors.push('ADMIN_PAGE_ERROR'))
 await login(ap,accounts.superAdmin)
 await run('admin review label takes precedence over failed payment status',async()=>{await ap.goto(webOrigin+'/admin/orders');const row=ap.getByRole('row').filter({hasText:'MVP-REVIEW'});await row.waitFor();const text=await row.innerText();assert(!text.includes('Payment failed'));assert(text.includes('Needs payment review'))})
 await run('admin order request failure exposes retry and recovers real rows',async()=>{
  let fail=true;const pattern='**/api/admin/orders*';await ap.route(pattern,r=>fail?r.abort('connectionfailed'):r.continue())
  try{await ap.goto(webOrigin+'/admin/orders');await ap.locator('.vb-message[role=alert]').first().waitFor({timeout:6000});fail=false;await ap.getByRole('button',{name:'Try again'}).click();await ap.getByRole('row').filter({hasText:'MVP-REVIEW'}).waitFor()}
  finally{await ap.unroute(pattern)}
 })
 await run('genuine empty maker results remain an empty state, not an error',async()=>{await page.goto(webOrigin+'/makers?state=AK');await page.getByText('No makers here yet',{exact:true}).waitFor();assert.equal(await page.locator('.vb-message[role=alert]').count(),0)})
 await run('R1 real cross-origin browser logout cannot clear a valid session cookie',async()=>{
  // A real local attacker document, with the same site but an untrusted origin, bypasses
  // any reliance on SameSite=Lax. API responses are never intercepted or fulfilled.
  const attacker=createHttpServer((req,res)=>{res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Local R1 test</title>')})
  await new Promise(r=>attacker.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+attacker.address().port
  await page.route(origin+'/**',route=>route.continue())
  try{
   const before=(await buyer.cookies()).find(c=>c.name==='vb_refresh');assert(before)
   await page.goto(origin)
   const observed=page.waitForResponse(r=>r.url()===api+'/api/auth/logout'&&r.request().method()==='POST')
   await page.evaluate(async url=>{await fetch(url,{method:'POST',mode:'no-cors',credentials:'include',headers:{'Content-Type':'text/plain;application/json'},body:JSON.stringify({refreshToken:'synthetic-attacker-owned-token'})})},api+'/api/auth/logout')
   const response=await observed;assert.equal(response.status(),415)
   assert((await response.request().allHeaders()).cookie?.includes('vb_refresh='),'The attack must actually carry the browser cookie')
   assert.equal(response.headers()['set-cookie'],undefined)
   assert.equal((await buyer.cookies()).find(c=>c.name==='vb_refresh')?.value,before.value)
   await page.goto(api+'/api/products')
   assert.equal(await page.evaluate(async()=> (await fetch('/api/auth/refresh',{method:'POST',credentials:'include'})).status),200)
   assert.equal(await page.evaluate(async()=> (await fetch('/api/auth/logout',{method:'POST',credentials:'include'})).status),200)
   assert.equal((await buyer.cookies()).filter(c=>c.name==='vb_refresh').length,0)
  }finally{await page.unroute(origin+'/**');attacker.closeAllConnections();await new Promise(r=>attacker.close(r))}
 })
 await sellerAdminAcceptance({context,login,run,api,webOrigin,accounts,pageErrors,out,adminPage:ap})
 assert.equal(checks.length,9+PHASE3_CHECKS,'MANDATORY_BROWSER_COUNT')
 assert.equal(pageErrors.length,0,'UNCAUGHT_BROWSER_ERRORS');assert.equal(providerAttempts.length,0,'PROVIDER_REQUEST_ATTEMPT')
}
try{await main()}catch(e){console.log('BROWSER_FAILURE: '+String(e.message).split('\n')[0]);failures.push('BROWSER_SETUP_OR_RUNTIME_FAILED')}
finally{
 if(browser)await browser.close().catch(()=>failures.push('CHROME_CLEANUP'))
 if(nextServer&&nextServer.exitCode===null&&nextServer.signalCode===null){nextServer.kill();await Promise.race([new Promise(r=>nextServer.once('exit',r)),nap(5000)]);if(nextServer.exitCode===null&&nextServer.signalCode===null)failures.push('WEB_CLEANUP')}
 writeFileSync(join(out,'browser-http-evidence.json'),JSON.stringify({api,webOrigin,responses:httpEvidence,browser:'installed Google Chrome',mockResponses:0},null,2))
 const result={expected:9+PHASE3_CHECKS,status:failures.length?'FAIL':'PASS',checks,failures,passed:checks.length,failed:failures.length,skipped:0,pageErrors:pageErrors.length,providerAttempts:providerAttempts.length,realApi:true,mockResponses:0,faultInjection:'abort selected requests only',webStopped:!nextServer||nextServer.exitCode!==null||nextServer.signalCode!==null}
 writeFileSync(c.browserResult,JSON.stringify(result,null,2));console.log(JSON.stringify(result));process.exitCode=failures.length?1:0
}
