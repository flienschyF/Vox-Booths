import {test,expect,beforeEach,mock} from 'bun:test'
import {stripeTestCredentialDigest,STRIPE_API_VERSION} from '../src/lib/stripe-test-config'
import {connectParams} from '../src/lib/connect-policy'
const config:any={stripeSecretKey:'sk_test_transport_fixture',stripeWebhookSecret:'whsec_transport_fixture',stripeTestPublishableKey:'pk_test_transport_fixture',stripeTestAccountId:'acct_platformfixture',paymentSafetyEnabled:true,s3:{bucket:''}}
config.stripeTestCredentialDigest=stripeTestCredentialDigest(config)
mock.module('../src/lib/env',()=>({env:config}))
const {stripe}=await import('../src/lib/services')
let calls=0,mode='ok'
globalThis.fetch=(async(input:any,init:any)=>{
 expect(new URL(String(input)).origin).toBe('https://api.stripe.com');calls++
 if(mode==='connection')throw Error('synthetic connection error')
 if(mode==='timeout')return await new Promise((_r,reject)=>init.signal.addEventListener('abort',()=>reject(Error('synthetic abort')),{once:true}))
 if(mode==='json')return new Response('not json')
 if(mode==='ok')return Response.json({id:'acct_fixture',object:'account'})
 return Response.json({error:{code:'synthetic_error'}},{status:Number(mode),headers:{'Stripe-Should-Retry':mode==='503'?'false':'true','Retry-After':'120'}})
}) as any
beforeEach(()=>{calls=0;intentCalls=0;mode='ok';config.stripeSecretKey='sk_test_transport_fixture';config.stripeTestCredentialDigest=stripeTestCredentialDigest(config)})
let intentCalls=0
const beforeConnectDispatch=async()=>{intentCalls++;return dispatchWindow()}
const dispatchWindow=()=>({databaseAt:Date.now(),monotonicAt:performance.now(),leaseExpiresAt:Date.now()+120000,replayExpiresAt:Date.now()+23*3600000})
const key='vb-connect-test-'+crypto.randomUUID()+'-account-v1',params=connectParams({id:'shop1',name:'Synthetic',slug:'synthetic'},{email:'seller@synthetic.example.test'},key,'http://fixture.test')
test('invalid credential preflight is tagged not_sent before fetch',async()=>{config.stripeTestCredentialDigest='0'.repeat(64);await expect(stripe('/accounts',params,'POST',{idempotencyKey:key,connectDispatch:dispatchWindow(),beforeConnectDispatch})).rejects.toMatchObject({status:503,code:'STRIPE_TEST_CONFIGURATION_REQUIRED',stripeRequestOutcome:'not_sent'});expect(calls).toBe(0)})
test('initialization failure is not_sent and never dispatched',async()=>{const p:any={};p.circular=p;await expect(stripe('/fixture-initialization',p)).rejects.toMatchObject({status:503,code:'STRIPE_REQUEST_NOT_SENT',stripeRequestOutcome:'not_sent'});expect(calls).toBe(0)})
test('invalid frozen profile is refused before fetch',async()=>{await expect(stripe('/accounts',{...params,country:'CA'},'POST',{idempotencyKey:key,connectDispatch:dispatchWindow(),beforeConnectDispatch})).rejects.toMatchObject({status:409,stripeRequestOutcome:'not_sent'});expect(calls).toBe(0)})
test('attested credential identity drift refuses dispatch',async()=>{await expect(stripe('/accounts',params,'POST',{idempotencyKey:key,connectDispatch:dispatchWindow(),beforeConnectDispatch,connectIdentity:{platformAccountId:'acct_platformfixture',apiVersion:STRIPE_API_VERSION,credentialDigest:'0'.repeat(64)}})).rejects.toMatchObject({status:503,stripeRequestOutcome:'not_sent'});expect(calls).toBe(0)})
test.each(['connection','timeout','json'])('%s after fetch stays uncertain',async m=>{mode=m;await expect(stripe('/accounts',params,'POST',{idempotencyKey:key,connectDispatch:dispatchWindow(),beforeConnectDispatch,timeoutMs:5})).rejects.toMatchObject({uncertain:true,stripeRequestOutcome:'unknown'});expect(calls).toBe(1)})
test.each([400,401,403,429,503])('HTTP %d preserves provider status without local not_sent tag',async status=>{mode=String(status);await expect(stripe('/accounts',params,'POST',{idempotencyKey:key,connectDispatch:dispatchWindow(),beforeConnectDispatch})).rejects.toMatchObject({httpStatus:status,stripeRequestOutcome:'unknown',uncertain:[429,503].includes(status)});expect(calls).toBe(1)})
test('provider retry prohibition is retained for Connect policy',async()=>{mode='503';await expect(stripe('/accounts',params,'POST',{idempotencyKey:key,connectDispatch:dispatchWindow(),beforeConnectDispatch})).rejects.toMatchObject({shouldRetry:false,httpStatus:503,uncertain:true})})
test('provider Retry-After is preserved for durable backoff',async()=>{mode='429';await expect(stripe('/accounts',params,'POST',{idempotencyKey:key,connectDispatch:dispatchWindow(),beforeConnectDispatch})).rejects.toMatchObject({shouldRetry:true,retryAfterMs:120000})})
test('a process paused after its DB fence cannot dispatch past the lease',async()=>{
 const window=dispatchWindow();window.monotonicAt-=130000
 await expect(stripe('/accounts',params,'POST',{idempotencyKey:key,connectDispatch:window,beforeConnectDispatch})).rejects.toMatchObject({code:'CONNECT_DISPATCH_EXPIRED',stripeRequestOutcome:'not_sent'});expect(calls).toBe(0)
})
test('a process paused past retention cannot dispatch even if its lease was extended',async()=>{
 const window=dispatchWindow();window.replayExpiresAt=window.databaseAt-1
 await expect(stripe('/accounts',params,'POST',{idempotencyKey:key,connectDispatch:window,beforeConnectDispatch})).rejects.toMatchObject({code:'CONNECT_DISPATCH_EXPIRED',stripeRequestOutcome:'not_sent'});expect(calls).toBe(0)
})
test('refusal after committed intent remains uncertain even with no fetch',async()=>{
 const beforeConnectDispatch=async()=>{intentCalls++;const window=dispatchWindow();window.leaseExpiresAt=window.databaseAt-1;return window}
 await expect(stripe('/accounts',params,'POST',{idempotencyKey:key,connectDispatch:dispatchWindow(),beforeConnectDispatch})).rejects.toMatchObject({uncertain:true,stripeRequestOutcome:'unknown'})
 expect(intentCalls).toBe(1);expect(calls).toBe(0)
})