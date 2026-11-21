import {test,expect,beforeEach,mock} from 'bun:test'
import {stripeTestCredentialDigest} from '../src/lib/stripe-test-config'
import {connectHash,connectParams,validConnectCreation,validConnectLink,CONNECT_LEASE_MS} from '../src/lib/connect-policy'
import {CONNECT_REPLAY_MS,replayPermitted,dispatchProvenAbsent,connectFailure} from '../src/lib/connect-recovery-policy'
const config:any={stripeSecretKey:'sk_test_connect_fixture',stripeWebhookSecret:'whsec_connect_fixture',stripeTestPublishableKey:'pk_test_connect_fixture',stripeTestAccountId:'acct_platformfixture',paymentSafetyEnabled:true,connectOnboardingSafetyEnabled:true,webUrl:'http://fixture.test'}
config.stripeTestCredentialDigest=stripeTestCredentialDigest(config)
mock.module('../src/lib/env',()=>({env:config}))
mock.module('../src/lib/connect-store',()=>({connectStore:{}}))
mock.module('../src/lib/services',()=>({stripe:()=>{throw Error('NO_TRANSPORT')}}))
const {createConnectOnboarding}=await import('../src/lib/connect-onboarding')
let rows:any,accounts:any[],calls:any[],now:number,available:boolean,behavior:string,byKey:Map<string,any>
function reset(){rows={shop:{id:'shop1',owner_id:'seller1',status:'approved',name:'Synthetic',slug:'synthetic'},payout:{stripe_account_id:null},operation:null};accounts=[];calls=[];byKey=new Map();now=Date.now();available=true;behavior='ok';config.connectOnboardingSafetyEnabled=true;config.stripeTestAccountId='acct_platformfixture';config.stripeTestCredentialDigest=stripeTestCredentialDigest(config)}
beforeEach(reset)
let chain=Promise.resolve()
const store:any={ready:async()=>true,transaction:async(_id:string,fn:any)=>{const prior=chain;let release:any;chain=new Promise<void>(r=>release=r);await prior;const copy=structuredClone(rows);let priorDispatch=copy.operation?.dispatch_state;try{const ctx:any={...copy,at:now,insert:async(o:any)=>{ctx.operation=o;priorDispatch=o.dispatch_state},save:async(o:any)=>{if(priorDispatch==='never_dispatched'&&o.dispatch_state==='possible')o.first_dispatch_at=new Date(now).toISOString();ctx.operation=o;priorDispatch=o.dispatch_state},bind:async(id:string)=>ctx.payout.stripe_account_id=id,status:async(s:string)=>ctx.payout.status=s,accountAvailable:async()=>available,audit:async()=>{}};const r=await fn(ctx);rows={shop:ctx.shop,payout:ctx.payout,operation:ctx.operation};return r}finally{release()}}}
const provider:any=async(path:string,p:any,method:string,opt:any={})=>{
 calls.push({path,p:structuredClone(p),method,opt});await new Promise(r=>setTimeout(r,1))
 if(path==='/account'){
  if(['attest_503','attest_401','attest_connection'].includes(behavior))throw Object.assign(Error('synthetic platform pre-send failure'),{httpStatus:behavior==='attest_connection'?undefined:Number(behavior.slice(7)),uncertain:behavior!=='attest_401'})
  return {id:config.stripeTestAccountId,object:'account'}
 }
 if(path==='/accounts'&&method==='POST'){
  if(behavior==='local')throw Object.assign(Error('synthetic local refusal'),{stripeRequestOutcome:'not_sent'})
  if(typeof opt.beforeConnectDispatch!=='function')throw Error('MISSING_DURABLE_DISPATCH_CALLBACK')
  await opt.beforeConnectDispatch()
  if(behavior==='crash_after_intent')throw Object.assign(Error('process lost after durable intent before fetch'),{uncertain:true})
  if(behavior==='reject')throw Object.assign(Error('invalid parameter'),{uncertain:false,httpStatus:400,safeCode:'PARAMETER_MISSING'})
  if(['503','429','401','403','400'].includes(behavior))throw Object.assign(Error('synthetic provider failure'),{uncertain:['503','429'].includes(behavior),httpStatus:Number(behavior),safeCode:behavior==='400'?'PLATFORM_ACCOUNT_REQUIRED':'FIXTURE_ERROR'})
  if(behavior==='connection')throw Object.assign(Error('synthetic connection loss'),{uncertain:true})
  const key=opt.idempotencyKey
  let a=byKey.get(key)
  if(!a){a={id:'acct_fixture'+(byKey.size+1),object:'account',type:'express',country:'US',metadata:p.metadata,payouts_enabled:false,capabilities:{transfers:'pending'},created:Math.floor(now/1000)};accounts.push(a);byKey.set(key,a)}
  if(behavior==='loss')throw Object.assign(Error('lost'),{uncertain:true})
  if(behavior==='invalid')return {...a,metadata:{shop_id:'other'}}
  return a
 }
 if(path==='/accounts'&&method==='GET'){
  let all=behavior==='empty'?[]:behavior==='duplicate'?[...accounts,...accounts]:accounts.filter(a=>a.created>=p.created.gte&&a.created<=p.created.lte)
  all=all.slice().sort((a,b)=>b.created-a.created||b.id.localeCompare(a.id))
  const start=p.starting_after?all.findIndex(a=>a.id===p.starting_after)+1:0,data=all.slice(start,start+100)
  return {object:'list',data,has_more:behavior==='incomplete'||start+data.length<all.length}
 }
 if(path.startsWith('/accounts/'))return accounts.find(a=>a.id===path.slice(10))
 if(path==='/account_links')return {object:'account_link',url:behavior==='badlink'?'https://evil.test':('https://connect.stripe.com/setup/c/'+p.account+'/synthetic'),expires_at:Math.floor(now/1000)+300}
 throw Error('unmodeled')
}
const actor={id:'seller1',email:'synthetic@example.test'},start=()=>createConnectOnboarding(store,provider).start('shop1',actor)
const posts=()=>calls.filter(c=>c.path==='/accounts'&&c.method==='POST')
const retryClock=()=>{now=Math.max(now+2001,Date.parse(rows.operation?.next_attempt_at||'')||0)}
const lose=async()=>{behavior='loss';await expect(start()).rejects.toMatchObject({status:409});behavior='ok';retryClock()}
test('frozen Express request and durable identity',async()=>{await start();expect(rows.operation.state).toBe('linked');expect(posts()[0].opt.idempotencyKey).toBe(rows.operation.operation_key);expect(validConnectCreation(posts()[0].p,rows.operation.operation_key)).toBe(true)})
test('repeated clicks reuse account but refresh onboarding link',async()=>{await start();await start();expect(posts()).toHaveLength(1);expect(calls.filter(c=>c.path==='/account_links')).toHaveLength(2)})
test('16 concurrent clicks create exactly one account',async()=>{const all=await Promise.allSettled(Array.from({length:16},start));expect(posts()).toHaveLength(1);expect(rows.payout.stripe_account_id).toBe('acct_fixture1');expect(all.some(r=>r.status==='fulfilled')).toBe(true);expect(all.filter(r=>r.status==='rejected').every((r:any)=>r.reason.status===409)).toBe(true)})
test('lost response preserves uncertainty',async()=>{await lose();expect(rows.operation.state).toBe('needs_reconciliation');expect(rows.payout.stripe_account_id).toBeNull();expect(rows.operation.last_request_outcome).toBe('unknown')})
test('restart recovery uses GET with original identity',async()=>{await lose();const key=rows.operation.operation_key;await start();expect(posts()).toHaveLength(1);expect(rows.operation.operation_key).toBe(key)})
test('beyond retention a verified account can still be adopted without POST',async()=>{await lose();now+=7*86400000;await start();expect(posts()).toHaveLength(1)})
test('complete empty scan permits only same-key same-parameters replay within window',async()=>{await lose();behavior='empty';await start();expect(posts()).toHaveLength(2);expect(byKey.size).toBe(1);expect(posts()[1].opt.idempotencyKey).toBe(posts()[0].opt.idempotencyKey);expect(posts()[1].p).toEqual(posts()[0].p)})
test.each(['duplicate','incomplete'])('recovery %s scan cannot authorize POST',async(mode)=>{await lose();behavior=mode;await expect(start()).rejects.toMatchObject({status:409});expect(rows.payout.stripe_account_id).toBeNull();expect(posts()).toHaveLength(1)})
test('invalid response evidence hashed privately',async()=>{behavior='invalid';await expect(start()).rejects.toMatchObject({status:409});expect(rows.operation.response_sha256).toHaveLength(64);expect(rows.operation.candidate_account_id).toBe('acct_fixture1');expect(rows.payout.stripe_account_id).toBeNull();expect(rows.operation.retry_policy).toBe('review')})
test('parameter changes require review rather than permanent rejection or new key',async()=>{behavior='reject';await expect(start()).rejects.toMatchObject({status:409});retryClock();behavior='ok';await expect(start()).rejects.toMatchObject({status:409});expect(posts()).toHaveLength(1);expect(rows.operation.state).toBe('needs_reconciliation');expect(rows.operation.retry_policy).toBe('review')})
test('cross-vendor association blocked',async()=>{available=false;await expect(start()).rejects.toMatchObject({status:409});expect(rows.payout.stripe_account_id).toBeNull();expect(rows.operation.last_error_code).toBe('ACCOUNT_ALREADY_ASSOCIATED')})
test('non-owner denied before provider mutation',async()=>{await expect(createConnectOnboarding(store,provider).start('shop1',{...actor,id:'other'})).rejects.toMatchObject({status:403});expect(calls).toHaveLength(0)})
test('suspended shop cannot refresh link',async()=>{await start();rows.shop.status='suspended';const n=calls.length;await expect(start()).rejects.toMatchObject({status:403});expect(calls).toHaveLength(n)})
test('platform configuration drift blocks recovery',async()=>{await lose();const n=calls.length;config.stripeTestAccountId='acct_drift';config.stripeTestCredentialDigest=stripeTestCredentialDigest(config);await expect(start()).rejects.toMatchObject({status:409});expect(calls).toHaveLength(n)})
test('request hash mismatch blocks recovery',async()=>{await lose();rows.operation.request_parameters.email='changed@example.test';const n=calls.length;await expect(start()).rejects.toMatchObject({status:409});expect(calls).toHaveLength(n)})
test('profile changes do not alter frozen request',async()=>{await lose();const h=rows.operation.request_sha256;rows.shop.name='New name';await start();expect(rows.operation.request_sha256).toBe(h);expect(posts()).toHaveLength(1)})
test('active lease cannot resend after restart',async()=>{await lose();rows.operation.state='in_flight';rows.operation.claim_token=crypto.randomUUID();rows.operation.lease_expires_at=new Date(now+CONNECT_LEASE_MS).toISOString();const n=calls.length;await expect(start()).rejects.toMatchObject({status:409,code:'CONNECT_SETUP_IN_PROGRESS'});expect(calls).toHaveLength(n)})
test('expired lease reconciles using GET',async()=>{await lose();rows.operation.state='in_flight';rows.operation.claim_token=crypto.randomUUID();rows.operation.lease_expires_at=new Date(now-1).toISOString();await start();expect(posts()).toHaveLength(1)})
test('disabled gate cannot fall back',async()=>{config.connectOnboardingSafetyEnabled=false;await expect(start()).rejects.toMatchObject({status:503});expect(rows.operation).toBeNull();expect(calls).toHaveLength(0)})
test('missing schema fails before mutation',async()=>{await expect(createConnectOnboarding({...store,ready:async()=>false},provider).start('shop1',actor)).rejects.toMatchObject({status:503});expect(calls).toHaveLength(0)})
test('legacy binding verified without creation',async()=>{rows.payout.stripe_account_id='acct_legacy';accounts.push({id:'acct_legacy',object:'account',type:'express',country:'US',payouts_enabled:true,capabilities:{transfers:'active'},metadata:{shop_id:'shop1'}});await start();expect(posts()).toHaveLength(0);expect(rows.payout.status).toBe('active')})
test('incomplete capability remains onboarding',async()=>{await start();expect(rows.payout.status).toBe('onboarding')})
test('invalid link cannot overwrite durable binding',async()=>{behavior='badlink';await expect(start()).rejects.toMatchObject({status:502});expect(rows.operation.state).toBe('linked');expect(rows.operation.last_error_code).toBe('INVALID_ACCOUNT_LINK');behavior='ok';await start();expect(posts()).toHaveLength(1)})
test('link validation rejects wrong account expired and URL credentials',()=>{const link={object:'account_link',url:'https://connect.stripe.com/setup/c/acct_other/token',expires_at:Math.floor(now/1000)+300};expect(validConnectLink(link,'acct_fixture',now)).toBe(false);expect(validConnectLink({...link,url:'https://x@connect.stripe.com/setup'},'acct_fixture',now)).toBe(false);expect(validConnectLink({...link,url:'https://connect.stripe.com/setup',expires_at:1},'acct_fixture',now)).toBe(false)})
test('unexpected creation parameters rejected',()=>{const key='vb-connect-test-'+crypto.randomUUID()+'-account-v1',p=connectParams(rows.shop,actor,key,config.webUrl);expect(validConnectCreation({...p,controller:{}},key)).toBe(false);expect(connectHash(undefined)).toHaveLength(64)})
test.each(['503','429','connection','400','401','403'])('recover %s before creation using GET first then same key',async(mode)=>{behavior=mode;await expect(start()).rejects.toMatchObject({status:409});const op=structuredClone(rows.operation);expect(accounts).toHaveLength(0);expect(op.state).not.toBe('rejected');retryClock();behavior='ok';const before=calls.length;await start();expect(accounts).toHaveLength(1);expect(posts()).toHaveLength(2);expect(posts()[0].opt.idempotencyKey).toBe(posts()[1].opt.idempotencyKey);expect(posts()[0].p).toEqual(posts()[1].p);expect(calls.slice(before).findIndex(c=>c.path==='/accounts'&&c.method==='GET')).toBeLessThan(calls.slice(before).findIndex(c=>c.path==='/accounts'&&c.method==='POST'));expect(rows.operation.first_attempt_at).toBe(op.first_attempt_at)})
test('configuration corrected by credential rotation is attested to same platform',async()=>{behavior='401';await expect(start()).rejects.toMatchObject({status:409});const key=rows.operation.operation_key;config.stripeSecretKey='sk_test_rotated_fixture';config.stripeTestCredentialDigest=stripeTestCredentialDigest(config);retryClock();behavior='ok';await start();expect(rows.operation.operation_key).toBe(key);expect(accounts).toHaveLength(1)})
test('local refusal after claim records not_sent and can recover',async()=>{behavior='local';await expect(start()).rejects.toMatchObject({status:409});expect(rows.operation.state).toBe('not_sent');expect(rows.operation.last_request_outcome).toBe('not_sent');expect(accounts).toHaveLength(0);retryClock();behavior='ok';await start();expect(accounts).toHaveLength(1)})
test('expired retention with no match never replays',async()=>{behavior='connection';await expect(start()).rejects.toMatchObject({status:409});now+=CONNECT_REPLAY_MS+1;behavior='ok';await expect(start()).rejects.toMatchObject({status:409});expect(posts()).toHaveLength(1);expect(rows.operation.last_error_code).toBe('REPLAY_WINDOW_OR_POLICY_REVIEW')})
test('missing or future first-dispatch evidence never permits replay',()=>{expect(replayPermitted({...rows.operation,dispatch_state:'possible',first_dispatch_at:null} as any,now)).toBe(false);expect(replayPermitted({dispatch_state:'possible',first_dispatch_at:new Date(now+120000).toISOString()} as any,now)).toBe(false)})
test('more than 400 accounts in the interval are completely paginated',async()=>{await lose();const target=accounts[0];target.created=Math.floor(now/1000)-1;for(let i=0;i<501;i++)accounts.push({id:'acct_unrelated'+i,created:Math.floor(now/1000),metadata:{shop_id:'other'}});const before=calls.length;await start();expect(calls.slice(before).filter(c=>c.path==='/accounts'&&c.method==='GET')).toHaveLength(6);expect(posts()).toHaveLength(1);expect(rows.payout.stripe_account_id).toBe(target.id)})
test('unrelated historical accounts are excluded by creation filter',async()=>{await lose();for(let i=0;i<1500;i++)accounts.push({id:'acct_historical'+i,created:1,metadata:{}});const before=calls.length;await start();expect(calls.slice(before).filter(c=>c.path==='/accounts'&&c.method==='GET')).toHaveLength(1)})
test('exhausted pagination cannot replay even with zero matching accounts',async()=>{behavior='connection';await expect(start()).rejects.toMatchObject({status:409});retryClock();behavior='ok';for(let i=0;i<1300;i++)accounts.push({id:'acct_dense'+i,created:Math.floor(now/1000),metadata:{}});await expect(start()).rejects.toMatchObject({status:409});expect(posts()).toHaveLength(1);expect(rows.operation.last_error_code).toBe('ACCOUNT_SEARCH_INCOMPLETE')})
test('malicious matching key with wrong shop is never adopted or replayed',async()=>{await lose();accounts[0].metadata.shop_id='victim';await expect(start()).rejects.toMatchObject({status:409});expect(posts()).toHaveLength(1);expect(rows.payout.stripe_account_id).toBeNull()})
test('actual platform mismatch blocks every account POST',async()=>{const bad:any=async(path:string,...rest:any[])=>path==='/account'?{id:'acct_otherplatform',object:'account'}:provider(path,...rest);await expect(createConnectOnboarding(store,bad).start('shop1',actor)).rejects.toMatchObject({status:409});expect(posts()).toHaveLength(0);expect(rows.operation.last_error_code).toBe('PLATFORM_IDENTITY_MISMATCH')})
test('durable retry backoff suppresses request storms',async()=>{behavior='503';await expect(start()).rejects.toMatchObject({status:409});const n=calls.length;behavior='ok';await expect(start()).rejects.toMatchObject({status:409,code:'CONNECT_RETRY_LATER'});expect(calls).toHaveLength(n)})
test('provider Retry-After and Should-Retry false are respected',()=>{const f=connectFailure({httpStatus:429,uncertain:true,retryAfterMs:120000},1);expect(f.delayMs).toBe(120000);expect(f.policy).toBe('replay');expect(connectFailure({httpStatus:503,uncertain:true,shouldRetry:false},1).policy).toBe('review')})
test('stale response cannot overwrite account bound by a newer claim',async()=>{let release!:()=>void,reached!:()=>void;const gate=new Promise<void>(r=>release=r),ready=new Promise<void>(r=>reached=r);let once=true;const paused:any=async(...a:any[])=>{const result=await provider(...a);if(a[0]==='/accounts'&&a[2]==='POST'&&once){once=false;reached();await gate}return result};const service=createConnectOnboarding(store,paused),old=service.start('shop1',actor);await ready;now+=CONNECT_LEASE_MS+1;await start();const bound=rows.payout.stripe_account_id;release();await expect(old).rejects.toMatchObject({status:409});expect(rows.payout.stripe_account_id).toBe(bound);expect(rows.operation.state).toBe('linked');expect(posts()).toHaveLength(1)})
test('process paused before dispatch cannot send after its claim was replaced',async()=>{let release!:()=>void,reached!:()=>void;const gate=new Promise<void>(r=>release=r),ready=new Promise<void>(r=>reached=r);let once=true;const paused:any=async(...a:any[])=>{const result=await provider(...a);if(a[0]==='/account'&&once){once=false;reached();await gate}return result};const old=createConnectOnboarding(store,paused).start('shop1',actor);await ready;now+=CONNECT_LEASE_MS+1;await start();release();await expect(old).rejects.toMatchObject({status:409});expect(posts()).toHaveLength(1);expect(rows.operation.state).toBe('linked')})
test('rate limit rejects excessive linked-account setup requests',async()=>{const service=createConnectOnboarding(store,provider);await service.start('shop1',actor);for(let i=0;i<29;i++)await service.start('shop1',actor);const n=calls.length;await expect(service.start('shop1',actor)).rejects.toMatchObject({status:429,code:'CONNECT_RATE_LIMITED'});expect(calls).toHaveLength(n)})
test('legacy rejected rows remain owner-controlled without automatic reset',async()=>{behavior='connection';await expect(start()).rejects.toMatchObject({status:409});rows.operation.state='rejected';retryClock();const n=calls.length;await expect(start()).rejects.toMatchObject({status:409});expect(calls).toHaveLength(n)})
test.each(['attest_503','attest_401','attest_connection','local'])('never dispatched %s permits first original request after 23 hours',async mode=>{
 behavior=mode;await expect(start()).rejects.toMatchObject({status:409})
 const first=structuredClone(rows.operation),priorActual=accounts.length
 expect(dispatchProvenAbsent(first)).toBe(true);expect(first.first_dispatch_at).toBeNull();expect(priorActual).toBe(0)
 now+=23*3600000+60000;behavior='ok';await start()
 expect(accounts).toHaveLength(1);expect(rows.operation.operation_key).toBe(first.operation_key);expect(rows.operation.request_sha256).toBe(first.request_sha256)
 expect(rows.operation.first_attempt_at).toBe(first.first_attempt_at);expect(Date.parse(rows.operation.first_dispatch_at)).toBe(now)
})
test.each(['attest_503','attest_401','attest_connection','local'])('never dispatched %s permits first original request after 8 days',async mode=>{
 behavior=mode;await expect(start()).rejects.toMatchObject({status:409});const first=structuredClone(rows.operation)
 expect(dispatchProvenAbsent(first)).toBe(true);now+=8*86400000;behavior='ok';await start()
 expect(accounts).toHaveLength(1);expect(rows.operation.operation_key).toBe(first.operation_key);expect(rows.operation.request_parameters).toEqual(first.request_parameters)
 expect(rows.operation.first_attempt_at).toBe(first.first_attempt_at);expect(Date.parse(rows.operation.first_dispatch_at)).toBe(now)
})
test('crash after intent preserves uncertainty and original dispatch deadline',async()=>{
 behavior='crash_after_intent';await expect(start()).rejects.toMatchObject({status:409})
 const first=rows.operation.first_dispatch_at
 expect(rows.operation.dispatch_state).toBe('possible');expect(first).not.toBeNull();expect(accounts).toHaveLength(0)
 now+=8*86400000;behavior='ok';const n=posts().length;await expect(start()).rejects.toMatchObject({status:409})
 expect(posts()).toHaveLength(n);expect(rows.operation.first_dispatch_at).toBe(first);expect(rows.operation.retry_policy).toBe('review')
})
test.each([undefined,null,'legacy_unknown'])('null timestamp with %s dispatch telemetry is not absence proof',async state=>{
 behavior='attest_503';await expect(start()).rejects.toMatchObject({status:409});rows.operation.dispatch_state=state;rows.operation.first_dispatch_at=null;retryClock();behavior='ok'
 const n=posts().length;await expect(start()).rejects.toMatchObject({status:409});expect(posts()).toHaveLength(n);expect(accounts).toHaveLength(0)
})
test.each([-1,0,1])('dispatch replay boundary delta %d milliseconds',delta=>{
 const first=now-CONNECT_REPLAY_MS-delta
 expect(replayPermitted({dispatch_state:'possible',first_dispatch_at:new Date(first).toISOString()} as any,now)).toBe(delta<0)
})
test('400 review cannot be laundered by a later platform 503 and retry',async()=>{
 behavior='reject';await expect(start()).rejects.toMatchObject({status:409});expect(rows.operation.retry_policy).toBe('review')
 const n=calls.length;retryClock();behavior='attest_503';await expect(start()).rejects.toMatchObject({status:409})
 expect(rows.operation.retry_policy).toBe('review');expect(calls).toHaveLength(n)
 retryClock();behavior='ok';await expect(start()).rejects.toMatchObject({status:409});expect(calls).toHaveLength(n);expect(accounts).toHaveLength(0)
})
test('hold joins latest stored review policy after an in-flight platform failure',async()=>{
 let release!:()=>void,reached!:()=>void
 const gate=new Promise<void>(r=>release=r),ready=new Promise<void>(r=>reached=r)
 const paused:any=async(...a:any[])=>{if(a[0]==='/account'){reached();await gate;throw Object.assign(Error('platform 503'),{httpStatus:503,uncertain:true})}return provider(...a)}
 const pending=createConnectOnboarding(store,paused).start('shop1',actor);await ready;rows.operation.retry_policy='review';release()
 await expect(pending).rejects.toMatchObject({status:409});expect(rows.operation.retry_policy).toBe('review')
 retryClock();behavior='ok';await expect(start()).rejects.toMatchObject({status:409});expect(posts()).toHaveLength(0)
})
test('later not_sent telemetry never erases an earlier possible dispatch',async()=>{
 behavior='connection';await expect(start()).rejects.toMatchObject({status:409});const first=rows.operation.first_dispatch_at
 retryClock();behavior='local';await expect(start()).rejects.toMatchObject({status:409});expect(rows.operation.first_dispatch_at).toBe(first);expect(rows.operation.dispatch_state).toBe('possible')
 now+=8*86400000;behavior='ok';const n=posts().length;await expect(start()).rejects.toMatchObject({status:409});expect(posts()).toHaveLength(n)
})
test('first claim age does not consume the later dispatch replay window',async()=>{
 behavior='attest_503';await expect(start()).rejects.toMatchObject({status:409});const key=rows.operation.operation_key,claim=rows.operation.first_attempt_at
 now+=8*86400000;behavior='loss';await expect(start()).rejects.toMatchObject({status:409});const dispatch=rows.operation.first_dispatch_at
 expect(dispatch).not.toBe(claim);expect(rows.operation.first_attempt_at).toBe(claim)
 now+=2*3600000;behavior='empty';await start()
 expect(accounts).toHaveLength(1);expect(posts()).toHaveLength(2);expect(posts().every(p=>p.opt.idempotencyKey===key)).toBe(true);expect(rows.operation.first_dispatch_at).toBe(dispatch)
})