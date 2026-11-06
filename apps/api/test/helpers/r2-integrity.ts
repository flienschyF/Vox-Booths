// Invoked only after native and SQL identity verification by the isolated Windows runner.
// No environment loading, credential-file access or standalone execution entry point.
import assert from 'node:assert/strict'
import type { SQL } from 'bun'
import { executeMigrations, type Migration } from '../../db/migration-plan'
import { migrationDriver } from '../../db/migration-driver'
type Check = (name: string, fn: () => Promise<void>) => Promise<boolean>
export async function r2IntegrityChecks(context: {
  admin: SQL; databasePrefix: string; migrations: Migration[]; check: Check
  connect(role: 'admin' | 'runtime' | 'migration', database: string): SQL
  verifyCluster(): Promise<void>
}) {
  const { admin, migrations, check } = context
  assert.match(context.databasePrefix, /^vb_(?:isolated_|pg17_disposable_)[a-f0-9]{12}$/)
  let sequence = 0
  let active: SQL[] = []
  async function database() {
    await Promise.all(active.map(client => client.close({timeout:3})))
    active = []
    await context.verifyCluster()
    const name = context.databasePrefix + '_r2_' + (++sequence)
    assert.match(name, /^vb_(?:isolated_|pg17_disposable_)[a-f0-9]{12}_r2_[0-9]+$/)
    await admin.unsafe('CREATE DATABASE "' + name + '"')
    const owner = context.connect('admin', name), app = context.connect('runtime', name), migrator = context.connect('migration', name)
    active = [owner,app,migrator]
    await owner.unsafe('CREATE SCHEMA voxbazaar AUTHORIZATION vb_owner')
    await owner.unsafe('REVOKE ALL ON SCHEMA voxbazaar FROM PUBLIC')
    await owner.unsafe('REVOKE TEMPORARY ON DATABASE "' + name + '" FROM PUBLIC')
    await executeMigrations(migrationDriver(migrator), migrations.slice(0,4))
    await app.begin(async tx => {
      await tx`insert into users(id,email,password_hash,full_name,role) values('owner','synthetic@example.test','not-a-login-hash','Synthetic','seller')`
      await tx`insert into categories(slug,name) values('fixture','Fixture')`
      await tx`insert into shops(id,slug,owner_id,name,city,state) values('shop','shop','owner','Synthetic','Test','VA')`
      await tx`insert into products(id,slug,shop_id,title,category,price_cents) values('product','product','shop','Synthetic','fixture',100)`
    })
    return {owner,app,migrator}
  }
  async function fixture(app: SQL, options: {payment?: unknown; total?: number; shipping?: number; fee?: number; payout?: number; items?: unknown; orphan?: boolean} = {}) {
    await app.begin(async tx => {
      const shipping = options.shipping ?? 0, total = options.total ?? (100 + shipping)
      await tx`insert into orders(id,email,access_key,contact,items_cents,shipping_cents,tax_cents,total_cents,payment)
        values('order','synthetic@example.test','synthetic-key',${app.json({fullName:'Synthetic'})},${total-shipping},${shipping},0,${total},${app.json(options.payment ?? {provider:'none',status:'paid'})})`
      if (!options.orphan) await tx`insert into vendor_orders(id,order_id,shop_id,items,delivery,processing_days,subtotal_cents,shipping_cents,tax_cents,platform_fee_cents,payout_cents,status)
        values('vendor','order','shop',${app.json(options.items ?? [{productId:'product',quantity:1,unitCents:100,lineCents:100}])},'ship',${app.json([1,2])},100,${shipping},0,${options.fee??5},${options.payout??(95+shipping)},'awaiting_shipment')`
    })
  }
  const violation = async (work: () => Promise<unknown>) => { await assert.rejects(work, (e: any) => e.errno === '23514') }
  await check('R2 upgrade: populated 0001-0004 preserves data, backfills items/history and reruns safely', async () => {
    const {app,migrator} = await database(); await fixture(app)
    await app`insert into refunds(id,order_id,vendor_order_id,amount_cents,reason,actor) values('refund','order','vendor',40,'Synthetic','test')`
    const before = JSON.stringify([...await app`select * from orders`])
    assert.deepEqual(await executeMigrations(migrationDriver(migrator),migrations),migrations.slice(4).map(m=>m.name))
    assert.equal(JSON.stringify([...await app`select * from orders`]),before)
    assert.equal((await app`select * from order_items`).length,1)
    assert.equal((await app`select * from order_status_history`).length,1)
    assert.equal((await app`select sum(amount_cents)::int as cents from refunds`)[0].cents,40)
    assert.deepEqual(await executeMigrations(migrationDriver(migrator),migrations),[])
  })
  for (const kind of ['payment','parent','refund','orphan','vendor','items'] as const) await check('R2 upgrade: '+kind+' invalid legacy data rolls back its migration and preserves rows', async () => {
    const {app,migrator,owner}=await database()
    await fixture(app, kind==='payment'?{payment:{}}:kind==='parent'?{total:200}:kind==='orphan'?{orphan:true}:
      kind==='vendor'?{shipping:100,fee:150,payout:50}:kind==='items'?{items:[{productId:'product',quantity:1,unitCents:100,lineCents:90}]}:{})
    if(kind==='refund')for(const id of ['r1','r2']) await app`insert into refunds(id,order_id,vendor_order_id,amount_cents,reason,actor) values(${id},'order','vendor',60,'Synthetic','test')`
    const snapshot=async()=>JSON.stringify({orders:[...await app`select * from orders`],vendors:[...await app`select * from vendor_orders`],refunds:[...await app`select * from refunds order by id`]})
    const before=await snapshot()
    await violation(()=>executeMigrations(migrationDriver(migrator),migrations))
    assert.equal(await snapshot(),before)
    const receipts=[...await app`select id,name,sha256 from schema_migrations order by id`]
    const count=kind==='items'?5:6
    assert.deepEqual(receipts.map(r=>({...r})),migrations.slice(0,count).map(({id,name,sha256})=>({id,name,sha256})))
    if(kind==='items')assert.equal((await owner`select to_regclass('voxbazaar.order_items') as table_name`)[0].table_name,null)
    else {
      assert.equal((await owner`select count(*)::int as n from pg_constraint where conname='orders_payment_shape' and conrelid='voxbazaar.orders'::regclass`)[0].n,0)
      assert.equal((await owner`select to_regprocedure('voxbazaar.validate_existing_financials()') as proc`)[0].proc,null)
      assert.equal((await app`select * from order_items`).length,kind==='orphan'?0:1)
    }
    assert.equal((await app`select has_table_privilege(current_user,'voxbazaar.schema_migrations','SELECT') as allowed`)[0].allowed,true)
    if(kind==='payment') {
      await app`update orders set payment=${app.json({provider:'none',status:'paid'})} where id='order'`
      assert.deepEqual(await executeMigrations(migrationDriver(migrator),migrations),[migrations[6]!.name])
    }
  })
  const {app,migrator}=await database()
  await executeMigrations(migrationDriver(migrator),migrations)
  const order = async (tx: any, id: string, payment: unknown, items: any[], subtotal: number) => {
    await tx`insert into orders(id,email,access_key,contact,items_cents,shipping_cents,tax_cents,total_cents,payment)
      values(${id},'synthetic@example.test','synthetic-key',${app.json({fullName:'Synthetic'})},${subtotal},0,0,${subtotal},${app.json(payment)})`
    await tx`insert into vendor_orders(id,order_id,shop_id,items,delivery,processing_days,subtotal_cents,shipping_cents,tax_cents,platform_fee_cents,payout_cents,status)
      values(${id},${id},'shop',${app.json(items)},'ship',${app.json([1,2])},${subtotal},0,0,0,${subtotal},'awaiting_shipment')`
  }
  const validItems=[{productId:'product',quantity:1,unitCents:100,lineCents:100}], paid={provider:'none',status:'paid'}
  for(const [i,payment]of [{},null,{provider:'none'},{status:'paid'},{provider:null,status:'paid'},{provider:'stripe',status:null},
    {provider:1,status:'paid'},{provider:'stripe',status:1},{provider:'cash',status:'paid'},{provider:'none',status:'failed'},
    {provider:'none',status:'requires_payment'},{provider:'stripe',status:'bogus'},[], 'paid'].entries())
    await check('R2 payment JSON negative '+i,async()=>violation(()=>app.begin(tx=>order(tx,'bad_payment_'+i,payment,validItems,100))))
  for(const [i,payment]of [paid,{provider:'stripe',status:'requires_payment'},{provider:'stripe',status:'paid'},{provider:'stripe',status:'failed'}].entries())
    await check('R2 payment JSON positive '+i,async()=>{await app.begin(tx=>order(tx,'good_payment_'+i,payment,validItems,100))})
  await check('R2 aggregate: parent without vendor order fails at commit and leaves no row',async()=>{
    await violation(()=>app.begin(async tx=>{
      await tx`insert into orders(id,email,access_key,contact,items_cents,shipping_cents,tax_cents,total_cents,payment)
        values('orphan','synthetic@example.test','key',${app.json({})},100,0,0,100,${app.json(paid)})`
    }))
    assert.equal((await app`select id from orders where id='orphan'`).length,0)
  })
  for(const [i,line]of [
    {quantity:1,unitCents:0,lineCents:0}, {quantity:1,unitCents:1,lineCents:1},
    {quantity:50,unitCents:20000000,lineCents:1000000000},
    {quantity:1,unitCents:2147483647,lineCents:2147483647}, {quantity:2147483647,unitCents:0,lineCents:0},
  ].entries())await check('R2 numeric accepted boundary '+i,async()=>{
    const items=[{productId:'product',...line}],subtotal=line.lineCents || 100
    if(line.lineCents===0)items.push({productId:'product',quantity:1,unitCents:100,lineCents:100})
    await app.begin(tx=>order(tx,'numeric_good_'+i,paid,items,subtotal))
    const [r]=await app`select quantity,unit_cents,line_cents from order_items where vendor_order_id=${'numeric_good_'+i} and line_no=1`
    assert.deepEqual({...r},{quantity:line.quantity,unit_cents:line.unitCents,line_cents:line.lineCents})
  })
  for(const [i,line]of [
    {quantity:0,unitCents:100,lineCents:0}, {quantity:-1,unitCents:100,lineCents:100},
    {quantity:1,unitCents:-1,lineCents:100}, {quantity:1,unitCents:1,lineCents:-1},
    {quantity:2147483648,unitCents:0,lineCents:0}, {quantity:1,unitCents:2147483648,lineCents:100},
    {quantity:1,unitCents:1,lineCents:2147483648}, {quantity:2,unitCents:2147483647,lineCents:100},
    {quantity:1.5,unitCents:100,lineCents:150}, {quantity:1,unitCents:'100',lineCents:100},
  ].entries())await check('R2 numeric refused boundary '+i,async()=>{
    await violation(()=>app.begin(tx=>order(tx,'numeric_bad_'+i,paid,[{productId:'product',...line}],100)))
    assert.equal((await app`select id from orders where id=${'numeric_bad_'+i}`).length,0)
  })
  await Promise.all(active.map(client => client.close({timeout:3})))
}
