// Real HTTP server and production route handlers; no route/service/module mocking.
import {readFileSync,writeFileSync} from 'node:fs'
async function main(){
  const c=JSON.parse(readFileSync(process.argv[2],'utf8')),u=new URL(process.env.DATABASE_URL!)
  if(u.hostname!=='127.0.0.1'||u.username!=='vb_app'||Number(u.port)!==c.pgPort||process.env.NODE_ENV!=='test'||process.env.ALLOW_UNPAID_TEST_ORDERS!=='true')throw Error('UNSAFE_SERVER')
  for(const key of ['STRIPE_SECRET_KEY','STRIPE_WEBHOOK_SECRET','SHIPPO_API_KEY','RESEND_API_KEY','S3_BUCKET','MIGRATION_DATABASE_URL'])if(process.env[key])throw Error('PROVIDER_CONFIG_PRESENT')
  let externalAttempts=0,apiErrors=0
  globalThis.fetch=(async()=>{externalAttempts++;throw Error('MVP_EXTERNAL_HTTP_FORBIDDEN')}) as any
  console.error=()=>{apiErrors++;console.log('MVP_API_ERROR_REDACTED')}
  const {sql}=await import('../src/lib/db')
  const [identity]=await sql`select current_user,pg_postmaster_start_time() as started,inet_server_port() as port,(select run from mvp_gate_identity) as run`
  const [role]=await sql`select rolsuper,rolbypassrls from pg_roles where rolname=current_user`
  if(identity.current_user!=='vb_app'||identity.run!==c.run||Number(identity.port)!==c.pgPort||role.rolsuper||role.rolbypassrls)throw Error('SERVER_IDENTITY')
  const {handle}=await import('../src/index')
  const server=Bun.serve({hostname:'127.0.0.1',port:c.apiPort||0,fetch:(request,srv)=>handle(request,srv)})
  writeFileSync(c.readyFile,JSON.stringify({run:c.run,url:server.url.origin,pid:process.pid,role:'vb_app'}))
  for await(const chunk of process.stdin){if(chunk.toString().trim()==='shutdown:'+c.run)break}
  await server.stop(true);await sql.close({timeout:5})
  writeFileSync(c.serverResult,JSON.stringify({run:c.run,status:externalAttempts===0&&apiErrors===0?'PASS':'FAIL',externalAttempts,apiErrors,role:'vb_app'}))
  process.exitCode=externalAttempts===0&&apiErrors===0?0:1
}
main().catch(()=>{console.log('MVP_API_START_FAILED');process.exitCode=1})
