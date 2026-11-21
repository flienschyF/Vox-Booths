import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { STRIPE_API_VERSION, assertStripeTestConfig, stripeTestCredentialDigest } from '../src/lib/stripe-test-config'
import { MemoryPaymentStore } from './helpers/payment-memory-store'
const synthetic = () => ({stripeSecretKey:'sk_test_synthetic_only',stripeWebhookSecret:'whsec_synthetic_only',
  stripeTestPublishableKey:'pk_test_synthetic_only',stripeTestAccountId:'acct_synthetic'})
const bound = () => {const c=synthetic();return {...c,stripeTestCredentialDigest:stripeTestCredentialDigest(c)}}
const config:any={...bound(),nodeEnv:'test',paymentSafetyEnabled:true,s3:{bucket:''},checkoutReservationMinutes:60}
mock.module('../src/lib/env',()=>({env:config}))
mock.module('../src/routes/orders',()=>({notifyPaid:async()=>{}}))
mock.module('../src/lib/db',()=>({sql:()=>{throw Error('UNMODELED_DATABASE_FORBIDDEN')},uid:()=>crypto.randomUUID(),audit:async()=>{}}))
const {createStripeWebhookProcessor}=await import('../src/lib/stripe-webhooks')
const {createRefundService}=await import('../src/lib/refunds')
const {createSellerTransferService}=await import('../src/lib/transfers')
const {stripe,StripeRequestError}=await import('../src/lib/services')
const {paymentIntentParams,paymentIntentKey,paymentProfile,CARD_PAYMENT_PROFILE}=await import('../src/lib/stripe-payment-profile')
const {createReservationService,INTERNAL_PAYMENT_KEYS,PAYMENT_RECOVERY_WINDOW_MS}=await import('../src/lib/checkout-safety')
const {expectedStripeLivemode}=await import('../src/lib/payment-policy')
const calls:{path:string;method:string;headers:Record<string,string>;body:string}[]=[],byKey=new Map<string,any>()
let timeoutAfterCreate=false,providerMethods:string[]|null=null
const intents=new Map<string,any>(),store=new MemoryPaymentStore(),T0=Date.parse('2026-11-10T00:00:00Z')
globalThis.fetch=(async(input:any,init:any)=>{
 const u=new URL(String(input));if(u.origin!=='https://api.stripe.com')throw Error('EXTERNAL_NETWORK_FORBIDDEN')
 // Complete in-process Response fixture: this function never delegates to native fetch.
 const c={path:u.pathname.replace('/v1',''),method:init.method,headers:init.headers,body:String(init.body||'')};calls.push(c)
 if(c.path==='/payment_intents'&&c.method==='POST'){
  let pi=byKey.get(c.headers['Idempotency-Key'])
  if(!pi){const f=new URLSearchParams(c.body);pi={id:'pi_synthetic'+(byKey.size+1),amount:Number(f.get('amount')),currency:f.get('currency'),livemode:false,
   metadata:{order_id:f.get('metadata[order_id]')},client_secret:'synthetic_client_secret',status:'requires_payment_method',
   payment_method_types:providerMethods||[f.get('allowed_payment_method_types[0]')||'card','us_bank_account'].slice(0,f.has('allowed_payment_method_types[0]')?1:2)}
   byKey.set(c.headers['Idempotency-Key'],pi);intents.set(pi.id,pi)}
  if(timeoutAfterCreate){timeoutAfterCreate=false;throw Error('Synthetic response loss after provider commit')}
  return Response.json(pi)
 }
 const match=c.path.match(/^\/payment_intents\/(pi_[A-Za-z0-9]+)(\/cancel)?$/)
 if(match){const pi=intents.get(match[1]);if(!pi)throw Error('Unknown synthetic intent');if(match[2])pi.status='canceled';return Response.json(pi)}
 if(['/transfers','/refunds','/accounts/acct_synthetic'].includes(c.path))return Response.json({data:[],has_more:false})
 throw Error('UNMODELED_PROVIDER_REQUEST')
}) as any
function seed(profile?:any){store.reset();store.clock=T0;const p:any={provider:'stripe',status:'requires_payment',reservationExpiresAt:new Date(T0+60000).toISOString()}
 if(profile!==undefined)p.paymentRequestProfile=profile
 const order={id:'order-synthetic',email:'buyer@synthetic.example.test',total_cents:3200,created_at:new Date(T0-1000).toISOString(),payment:p}
 store.data.orders.set(order.id,order);store.data.vendors.set('vo-synthetic',{id:'vo-synthetic',order_id:order.id,status:'awaiting_shipment',history:[],items:[{productId:'product-synthetic',quantity:1}]});store.data.stock.set('product-synthetic',0);return order}
const service=()=>createReservationService(store,stripe,()=>store.clock)
beforeEach(()=>{Object.assign(config,bound(),{paymentSafetyEnabled:true});calls.length=0;byKey.clear();intents.clear();timeoutAfterCreate=false;providerMethods=null;seed()})
describe('fail-closed credential configuration',()=>{
 test('accepts owner-bound synthetic test bundle; not an activation grant',()=>{expect(()=>assertStripeTestConfig(config)).not.toThrow();expect(expectedStripeLivemode()).toBe(false)})
 test.each(['sk_live_synthetic','rk_live_synthetic','pk_test_wrongtype','sk_test_',' sk_test_synthetic','sk_test_synthetic\n'])('rejects secret key %s before fetch',async key=>{config.stripeSecretKey=key;await expect(stripe('/refunds',{},'GET')).rejects.toMatchObject({status:503});expect(calls).toHaveLength(0)})
 test('supports a separately bound restricted test key',async()=>{config.stripeSecretKey='rk_test_synthetic_only';config.stripeTestCredentialDigest=stripeTestCredentialDigest(config);await stripe('/refunds',{},'GET');expect(calls).toHaveLength(1)})
 for(const field of ['stripeSecretKey','stripeWebhookSecret','stripeTestPublishableKey','stripeTestAccountId','stripeTestCredentialDigest'])test('missing '+field+' cannot reach Stripe',async()=>{config[field]='';await expect(stripe('/transfers',{},'GET')).rejects.toMatchObject({status:503});expect(calls).toHaveLength(0)})
 for(const [field,value] of [['stripeSecretKey','sk_test_changed'],['stripeWebhookSecret','whsec_changed'],['stripeTestPublishableKey','pk_test_changed'],['stripeTestAccountId','acct_changed'],['stripeTestPublishableKey','pk_live_synthetic'],['stripeTestAccountId','acct_bad_identity'],['stripeTestCredentialDigest','0'.repeat(64)]])test('changed/invalid '+field+' rejects before outbound',async()=>{config[field]=value;await expect(stripe('/transfers',{},'POST')).rejects.toMatchObject({status:503});expect(calls).toHaveLength(0)})
 test('invalid configuration never echoes keys or bundle identifiers',async()=>{config.stripeTestCredentialDigest='0'.repeat(64);try{await stripe('/refunds',{},'GET');throw Error('Expected denial')}catch(e:any){const text=JSON.stringify({code:e.code,message:e.message});for(const v of Object.values(synthetic()))expect(text).not.toContain(v)}expect(calls).toHaveLength(0)})
 test('activation remains independently required even for valid bundle',async()=>{config.paymentSafetyEnabled=false;await expect(stripe('/refunds',{},'GET')).rejects.toMatchObject({status:503,code:'PAYMENT_SAFETY_DISABLED'});expect(calls).toHaveLength(0)})
 test('recognized live mode is refused before financial work',()=>{config.stripeSecretKey='sk_live_synthetic';expect(()=>expectedStripeLivemode()).toThrow();expect(calls).toHaveLength(0)})
})
describe('pinned card-only transport',()=>{
 test('new requests use the supported pinned API version',async()=>{await stripe('/transfers',{},'GET');expect(calls[0].headers['Stripe-Version']).toBe(STRIPE_API_VERSION);expect(STRIPE_API_VERSION).toBe('2026-10-28.endive')})
 test('new persisted profile creates only card types with v2 key',async()=>{const order=seed(CARD_PAYMENT_PROFILE);await service().checkout(order.id);const c=calls[0],f=new URLSearchParams(c.body);expect(f.get('allowed_payment_method_types[0]')).toBe('card');expect(f.has('automatic_payment_methods[enabled]')).toBe(false);expect(c.headers['Idempotency-Key']).toBe('vb-order-order-synthetic-payment-v2-card');expect(c.headers['Stripe-Version']).toBe(STRIPE_API_VERSION);expect(f.get('amount')).toBe('3200');expect(f.get('currency')).toBe('usd');expect(f.get('transfer_group')).toBe(order.id)})
 test.each([['card','us_bank_account'],['card','link'],['us_bank_account'],[]].map(methods=>[methods] as [string[]]))('expanded/non-card response %j cannot expose a client secret',async methods=>{const order=seed(CARD_PAYMENT_PROFILE);providerMethods=methods;await expect(service().checkout(order.id)).rejects.toMatchObject({code:'PAYMENT_RECONCILIATION_REQUIRED'});expect(store.data.orders.get(order.id).payment.reconciliationRequired).toBe(true);expect(store.data.stock.get('product-synthetic')).toBe(0)})
 test('malformed card evidence is rejected',async()=>{const order=seed(CARD_PAYMENT_PROFILE);await service().checkout(order.id);intents.values().next().value.payment_method_types=null;await expect(service().checkout(order.id)).rejects.toMatchObject({code:'PAYMENT_RECONCILIATION_REQUIRED'})})
 test('new-policy body cannot bypass allowlist at the transport',async()=>{const order=seed(CARD_PAYMENT_PROFILE),params:any=paymentIntentParams(order);params.allowed_payment_method_types.push('us_bank_account');await expect(stripe('/payment_intents',params,'POST',{idempotencyKey:paymentIntentKey(order.id,CARD_PAYMENT_PROFILE)})).rejects.toMatchObject({status:409});expect(calls).toHaveLength(0)})
 test('new timeout retry repeats identical body, key and version without second intent',async()=>{const order=seed(CARD_PAYMENT_PROFILE);timeoutAfterCreate=true;await expect(service().checkout(order.id)).rejects.toBeInstanceOf(StripeRequestError);await service().checkout(order.id);const create=calls.filter(c=>c.method==='POST');expect(create).toHaveLength(2);expect(create[0]).toEqual(create[1]);expect(byKey.size).toBe(1);expect(store.data.stock.get('product-synthetic')).toBe(0)})
 test('concurrent new attempts use one stable provider operation',async()=>{const order=seed(CARD_PAYMENT_PROFILE);await Promise.all(Array.from({length:16},()=>service().checkout(order.id)));expect(byKey.size).toBe(1);expect(new Set(calls.filter(c=>c.method==='POST').map(c=>c.headers['Idempotency-Key'])).size).toBe(1)})
 test('new-profile expiry uses same request before a single release',async()=>{const order=seed(CARD_PAYMENT_PROFILE);store.clock=T0+120000;await service().expire();expect(calls[0].headers['Idempotency-Key']).toBe(paymentIntentKey(order.id,CARD_PAYMENT_PROFILE));expect(store.data.stock.get('product-synthetic')).toBe(1);await service().expire();expect(store.data.stock.get('product-synthetic')).toBe(1)})
 test('private request profile is in DTO exclusion allowlist',()=>expect([...INTERNAL_PAYMENT_KEYS]).toContain('paymentRequestProfile'))
})
test('signed non-card event cannot settle a new-profile order',async()=>{
 const order=seed(CARD_PAYMENT_PROFILE),event={id:'evt_synthetic',type:'payment_intent.succeeded',livemode:false,data:{object:{id:'pi_synthetic',metadata:{order_id:order.id},amount:3200,amount_received:3200,currency:'usd',latest_charge:'ch_synthetic',status:'succeeded',payment_method_types:['us_bank_account']}}}
 const process=createStripeWebhookProcessor(store,async()=>true,async()=>{},()=>store.clock,stripe)
 await expect(process(JSON.stringify(event),'synthetic')).rejects.toMatchObject({code:'PAYMENT_EVENT_MISMATCH'});expect(store.data.orders.get(order.id).payment.status).toBe('requires_payment');expect(store.data.stock.get('product-synthetic')).toBe(0);expect(store.data.receipts.size).toBe(0)
})
test('signed card success settles a new-profile order once',async()=>{
 const order=seed(CARD_PAYMENT_PROFILE),event={id:'evt_synthetic',type:'payment_intent.succeeded',livemode:false,data:{object:{id:'pi_synthetic',metadata:{order_id:order.id},amount:3200,amount_received:3200,currency:'usd',latest_charge:'ch_synthetic',status:'succeeded',payment_method_types:['card']}}}
 const process=createStripeWebhookProcessor(store,async()=>true,async()=>{},()=>store.clock,stripe)
 await process(JSON.stringify(event),'synthetic');await process(JSON.stringify(event),'synthetic');expect(store.data.orders.get(order.id).payment.status).toBe('paid');expect(store.data.receipts.size).toBe(1);expect(store.data.stock.get('product-synthetic')).toBe(0)
})
describe('legacy attempt compatibility',()=>{
 test('unmarked order keeps exact original params and v1 key',()=>{const order=seed();expect(paymentProfile(order)).toBe('legacy-v1');expect(paymentIntentParams(order)).toEqual({amount:3200,currency:'usd',receipt_email:order.email,transfer_group:order.id,automatic_payment_methods:{enabled:true},metadata:{order_id:order.id}});expect(paymentIntentKey(order.id)).toBe('vb-order-order-synthetic-payment-v1')})
 test('legacy response loss replays same original request and absence of version header',async()=>{const order=seed();timeoutAfterCreate=true;await expect(service().checkout(order.id)).rejects.toBeInstanceOf(StripeRequestError);await service().checkout(order.id);const create=calls.filter(c=>c.method==='POST');expect(create).toHaveLength(2);expect(create[0]).toEqual(create[1]);expect(create[0].headers['Stripe-Version']).toBeUndefined();expect(new URLSearchParams(create[0].body).get('automatic_payment_methods[enabled]')).toBe('true');expect(byKey.size).toBe(1)})
 test('linked legacy intent remains a GET and is never replaced with card-only intent',async()=>{const order=seed();await service().checkout(order.id);calls.length=0;await service().checkout(order.id);expect(calls).toHaveLength(1);expect(calls[0].method).toBe('GET');expect(calls[0].headers['Stripe-Version']).toBe(STRIPE_API_VERSION)})
 test('legacy processing preserves reservation and financial state',async()=>{const order=seed();await service().checkout(order.id);intents.values().next().value.status='processing';const before=structuredClone(store.data.orders.get(order.id).payment);expect(await service().checkout(order.id)).toEqual({mode:'stripe',status:'processing'});expect(store.data.orders.get(order.id).payment).toEqual(before);expect(store.data.stock.get('product-synthetic')).toBe(0)})
 test('unlinked legacy attempt beyond 23 hours never makes a provider call',async()=>{const order=seed();store.clock=T0+PAYMENT_RECOVERY_WINDOW_MS;await expect(service().checkout(order.id)).rejects.toMatchObject({code:'PAYMENT_RECONCILIATION_REQUIRED'});expect(calls).toHaveLength(0);expect(store.data.stock.get('product-synthetic')).toBe(0)})
 test('legacy expiry retains v1 replay then definitive cancellation release',async()=>{seed();store.clock=T0+120000;await service().expire();expect(calls[0].headers['Stripe-Version']).toBeUndefined();expect(calls[0].headers['Idempotency-Key']).toBe(paymentIntentKey('order-synthetic'));expect(store.data.stock.get('product-synthetic')).toBe(1)})
 test.each(['future-v3',null,{},'legacy-v1'])('unknown persisted profile %j cannot create a replacement',async profile=>{const order=seed(profile);await expect(service().checkout(order.id)).rejects.toMatchObject({code:'PAYMENT_RECONCILIATION_REQUIRED'});expect(calls).toHaveLength(0);expect(store.data.stock.get('product-synthetic')).toBe(0)})
 test('legacy-header exception cannot be used on another endpoint',async()=>{await expect(stripe('/transfers',{},'POST',{legacyPaymentIntent:true})).rejects.toMatchObject({status:409});expect(calls).toHaveLength(0)})
 test('legacy header exception rejects altered historical body or key',async()=>{const order=seed(),params:any=paymentIntentParams(order);params.automatic_payment_methods.enabled=false;await expect(stripe('/payment_intents',params,'POST',{legacyPaymentIntent:true,idempotencyKey:paymentIntentKey(order.id)})).rejects.toMatchObject({status:409});expect(calls).toHaveLength(0)})
})


// P1: original 49 scenarios above remain intact; these use static pins, never the financial suites' fixture getter.
const invalidP1=[['wrong digest',{stripeTestCredentialDigest:'0'.repeat(64)}],['missing publishable key',{stripeTestPublishableKey:''}],['mismatched account',{stripeTestAccountId:'acct_unapproved'}],['changed webhook secret',{stripeWebhookSecret:'whsec_unapproved'}]] as const
function paidP1(){const order=seed(CARD_PAYMENT_PROFILE);Object.assign(order.payment,{status:'paid',intentId:'pi_synthetic',chargeId:'ch_synthetic'});Object.assign(store.data.vendors.get('vo-synthetic'),{shop_id:'shop-synthetic',subtotal_cents:3200,shipping_cents:0,tax_cents:0,payout_cents:3000,status:'delivered'});store.data.accounts.set('shop-synthetic',{stripe_account_id:'acct_syntheticconnect',status:'active',shop_status:'approved'});return order}
for(const [label,changes]of invalidP1)test('P1 pre-mutation boundary: '+label,async()=>{
 const order=paidP1(),refund=createRefundService(store,stripe,()=>store.clock),transfer=createSellerTransferService(store,stripe,()=>store.clock),before=structuredClone(store.data)
 Object.assign(config,changes)
 await expect(service().checkout(order.id)).rejects.toMatchObject({status:503,code:'STRIPE_TEST_CONFIGURATION_REQUIRED'})
 await expect(service().expire()).rejects.toMatchObject({status:503,code:'STRIPE_TEST_CONFIGURATION_REQUIRED'})
 await expect(refund.refund({orderId:order.id,vendorOrderId:'vo-synthetic',kind:'admin',amountCents:100,reason:'Synthetic P1',actor:'synthetic'})).rejects.toMatchObject({status:503,code:'STRIPE_TEST_CONFIGURATION_REQUIRED'})
 await expect(store.transaction(tx=>transfer.enqueue(tx,store.data.vendors.get('vo-synthetic'),order.payment))).rejects.toMatchObject({status:503,code:'STRIPE_TEST_CONFIGURATION_REQUIRED'})
 await expect(transfer.process('vo-synthetic')).rejects.toMatchObject({status:503,code:'STRIPE_TEST_CONFIGURATION_REQUIRED'})
 expect(store.data).toEqual(before);expect(calls).toHaveLength(0)
})
for(const [label,changes]of invalidP1)test('P1 existing pending refund/transfer preserved: '+label,async()=>{
 const order=paidP1(),refund=createRefundService(store,stripe,()=>store.clock),transfer=createSellerTransferService(store,stripe,()=>store.clock)
 await store.transaction(tx=>transfer.enqueue(tx,store.data.vendors.get('vo-synthetic'),order.payment))
 order.payment.pendingRefund={key:'vb-refund-test-synthetic',vendorOrderId:'vo-synthetic',amountCents:100,kind:'admin',reason:'synthetic',actor:'synthetic',at:new Date(T0-180000).toISOString()}
 const before=structuredClone(store.data);Object.assign(config,changes)
 await expect(refund.reconcile(order.id)).rejects.toMatchObject({status:503,code:'STRIPE_TEST_CONFIGURATION_REQUIRED'})
 await expect(transfer.process('vo-synthetic')).rejects.toMatchObject({status:503,code:'STRIPE_TEST_CONFIGURATION_REQUIRED'})
 expect(store.data).toEqual(before);expect(calls).toHaveLength(0)
})
test('P1 valid local bundle keeps genuinely uncertain refund outcome on hold',async()=>{
 const order=paidP1(),refund=createRefundService(store,stripe,()=>store.clock)
 await expect(refund.refund({orderId:order.id,vendorOrderId:'vo-synthetic',kind:'admin',amountCents:100,reason:'Synthetic uncertainty',actor:'synthetic'})).rejects.toMatchObject({status:502,code:'REFUND_REQUIRES_RECONCILIATION'})
 expect(order.payment.pendingRefund).toBeDefined();expect(order.payment.refundReconciliationRequired).toBe(true);expect(calls).toHaveLength(1)
})
