import{readFileSync,writeFileSync,appendFileSync}from'node:fs';import{join}from'node:path';import{createHmac}from'node:crypto';
const c=JSON.parse(readFileSync(process.argv[2],'utf8')),base=c.source,tag=(t:string|undefined)=>t?createHmac('sha256',c.run).update(t).digest('hex').slice(0,12):null;
if(new URL(process.env.DATABASE_URL!).hostname!=='127.0.0.1'||new URL(process.env.DATABASE_URL!).username!=='vb_app'||[3100,4100,55481].includes(c.pgPort))throw Error('UNSAFE_TARGET');
for(const k of['PAYMENT_SAFETY_ENABLED','PAYMENT_MONITOR_ENABLED','CONNECT_ONBOARDING_SAFETY_ENABLED'])if(process.env[k]!=='false')throw Error('ACTIVATION_REFUSED');
for(const k of['STRIPE_SECRET_KEY','STRIPE_WEBHOOK_SECRET','SHIPPO_API_KEY','RESEND_API_KEY','S3_BUCKET','MIGRATION_DATABASE_URL'])if(process.env[k])throw Error('PROVIDER_CONFIG_REFUSED');
let externalAttempts=0,apiErrors=0,id=0,armed:string|null=null;const gates=new Map<string,()=>void>();
globalThis.fetch=(async()=>{externalAttempts++;throw Error('EXTERNAL_FORBIDDEN')})as any;
const emit=(event:string,data:any={})=>appendFileSync(c.serverEvents,JSON.stringify({time:new Date().toISOString(),event,...data})+'\n');
console.error=()=>{apiErrors++;emit('api_error')};
const{sql}=await import(join(base,'apps/api/src/lib/db.ts'));
const observation = new Bun.SQL(c.observerUrl,{max:1,connection:{search_path:'pg_catalog,voxbazaar,pg_temp'}});
const[identity]=await sql`select current_user,inet_server_port() as port,(select run from mvp_gate_identity) as run`;
if(identity.current_user!=='vb_app'||Number(identity.port)!==c.pgPort||identity.run!==c.run)throw Error('APP_IDENTITY');
const{assertAuthSchema}=await import(join(base,'apps/api/src/lib/auth.ts'));await assertAuthSchema();
const{handle}=await import(join(base,'apps/api/src/index.ts'));
const state=async(token:string|undefined)=>{if(!token)return null;const digest=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))).toString('hex');const[r]=await observation`select user_id,revoked_at,expires_at from refresh_tokens where token_hash=${digest}`;return r?{tag:tag(token),user:r.user_id,revoked:!!r.revoked_at,expired:new Date(r.expires_at).getTime()<Date.now()}: {tag:tag(token),missing:true}};
const server=Bun.serve({hostname:'127.0.0.1',port:c.apiPort,fetch:async(req,srv)=>{
 const path=new URL(req.url).pathname,n=++id,isAuth=path.startsWith('/api/auth/');let token=req.headers.get('cookie')?.match(/(?:^|;\s*)vb_refresh=([^;]+)/)?.[1],bodyToken=false;
 if(isAuth&&req.method==='POST'&&req.headers.get('content-type')?.includes('application/json')){try{const b=await req.clone().json();if(b.refreshToken){token=b.refreshToken;bodyToken=true}}catch{}}
 if(isAuth)emit('request',{id:n,method:req.method,path,native:bodyToken,old:await state(token)});
 const response=await handle(req,srv);
 if(isAuth){const next=response.headers.get('set-cookie')?.match(/vb_refresh=([^;]*)/)?.[1];emit('handled',{id:n,path,status:response.status,old:await state(token),next:next?await state(next):null,setCookie:response.headers.has('set-cookie')});
  if(armed&&path==='/api/auth/refresh'&&response.status===200){const gate=armed;armed=null;const held=new Promise<void>(r=>gates.set(gate,r));emit('held',{gate,id:n,old:await state(token),next:await state(next)});await held;emit('released',{gate,id:n});}
 }
 return response;
}});
writeFileSync(c.readyFile,JSON.stringify({run:c.run,url:server.url.origin,pid:process.pid,role:'vb_app'}));emit('ready',{pid:process.pid,role:'vb_app'});
let lastCommand='';const controlTimer=setInterval(()=>{try{const command=JSON.parse(readFileSync(c.gateCommand,'utf8'));if(command.id===lastCommand)return;lastCommand=command.id;if(command.action==='arm'){armed=command.gate;emit('armed',{gate:armed})}if(command.action==='release'){gates.get(command.gate)?.();gates.delete(command.gate)}}catch{}},10);
let buf='';outer:for await(const part of process.stdin){buf+=part.toString();let i;while((i=buf.indexOf('\n'))>=0){const line=buf.slice(0,i);buf=buf.slice(i+1);if(line==='shutdown:'+c.run)break outer;if(line.startsWith('arm:')){armed=line.slice(4);emit('armed',{gate:armed})}if(line.startsWith('release:')){const g=line.slice(8);gates.get(g)?.();gates.delete(g)} }}
clearInterval(controlTimer);for(const r of gates.values())r();await server.stop(true);await sql.close({timeout:5});await observation.close();writeFileSync(c.serverResult,JSON.stringify({status:externalAttempts===0&&apiErrors===0?'PASS':'FAIL',externalAttempts,apiErrors,role:'vb_app'}));