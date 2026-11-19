import {readFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {stripeTestCredentialDigest} from '../src/lib/stripe-test-config'
const p=JSON.parse(readFileSync(process.argv[2],'utf8')),c=p.control
if(new URL(c.adminUrl).hostname!=='127.0.0.1'||!c.data.includes('mvp-native-')||process.env.NODE_ENV!=='test')throw Error('UNSAFE_RESTART')
Object.assign(process.env,{DATABASE_URL:c.adminUrl.replace('mvp_fixture_admin@','vb_app@'),DATABASE_SCHEMA:'voxbazaar',DATABASE_SSL_MODE:'disable',PAYMENT_SAFETY_ENABLED:'false',PAYMENT_MONITOR_ENABLED:'false',CONNECT_ONBOARDING_SAFETY_ENABLED:'false',STRIPE_SECRET_KEY:'',STRIPE_WEBHOOK_SECRET:''})
const {env}=await import('../src/lib/env')
Object.assign(env,{stripeSecretKey:'sk_test_connect_fixture',stripeWebhookSecret:'whsec_connect_fixture',stripeTestPublishableKey:'pk_test_connect_fixture',stripeTestAccountId:'acct_platformfixture',paymentSafetyEnabled:true,connectOnboardingSafetyEnabled:true})
env.stripeTestCredentialDigest=stripeTestCredentialDigest(env)
let calls=0
globalThis.fetch=(async(input:any,init:any={})=>{const u=new URL(String(input));assert.equal(u.origin,'https://api.stripe.com');assert.notEqual(init.method==='POST'&&u.pathname==='/v1/accounts',true);calls++
 if(u.pathname==='/v1/account')return Response.json({id:'acct_platformfixture',object:'account'})
 if(u.pathname==='/v1/accounts')return Response.json({object:'list',data:p.accounts,has_more:false})
 if(u.pathname.startsWith('/v1/accounts/'))return Response.json(p.accounts.find((a:any)=>a.id===u.pathname.slice(13)))
 if(u.pathname==='/v1/account_links')return Response.json({object:'account_link',url:'https://connect.stripe.com/setup/synthetic',expires_at:Math.floor(Date.now()/1000)+300})
 throw Error('UNKNOWN_RESTART_REQUEST')
}) as any
const {sql}=await import('../src/lib/db')
try{
 const [id]=await sql`select current_user,(select run from mvp_gate_identity) as run`;assert.equal(id.current_user,'vb_app');assert.equal(id.run,c.run)
 const [s]=await sql`select owner_id from shops where id=${p.shop}`
 const {startConnectOnboarding,createConnectOnboarding}=await import('../src/lib/connect-onboarding')
 if(process.argv[3]==='--crash-after-intent'){
  const crashProvider:any=async(path:string,_params:any,method:string,options:any)=>{
   if(path==='/account')return {id:'acct_platformfixture',object:'account'}
   if(path==='/accounts'&&method==='POST'){
    assert.equal(typeof options.beforeConnectDispatch,'function')
    await options.beforeConnectDispatch()
    console.log('INTENT_COMMITTED_NO_ACCOUNT_POST')
    process.exit(0)
   }
   throw Error('UNEXPECTED_CRASH_PROBE_REQUEST')
  }
  await createConnectOnboarding(undefined,crashProvider).start(p.shop,{id:s.owner_id,email:'synthetic@example.test'})
  throw Error('CRASH_BOUNDARY_NOT_REACHED')
 }
 const r=await startConnectOnboarding(p.shop,{id:s.owner_id,email:'synthetic@example.test'})
 assert.match(r.url,/^https:\/\/connect.stripe.com\//);assert.equal(calls,4);console.log('PASS fresh process restricted-role recovery GET only')
}finally{await sql.close({timeout:5})}