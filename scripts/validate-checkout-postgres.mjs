// Creates a NEW disposable PostgreSQL 16 cluster. Never reads app env files or uses an existing listener.
import {spawnSync} from 'node:child_process'
import {mkdirSync,writeFileSync,readFileSync,existsSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {createServer} from 'node:net'
const root=resolve(import.meta.dirname,'..'), bin='C:/Program Files/PostgreSQL/16/bin'
const out=join(root,'tmp','postgres-checkout-'+Date.now()),data=join(out,'cluster');mkdirSync(out,{recursive:true})
const env=Object.fromEntries(['SystemRoot','WINDIR','PATH','PATHEXT','TEMP','TMP','COMSPEC'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]))
const port=await new Promise((resolve,reject)=>{const s=createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?reject(e):resolve(p))})})
const results=[]
const run=(name,exe,args,extra={})=>{const r=spawnSync(exe,args,{env:{...env,...extra},cwd:root,encoding:'utf8',windowsHide:true,timeout:60000,maxBuffer:4*1024*1024});writeFileSync(join(out,name+'.log'),(r.stdout||'')+(r.stderr||'')+(r.error?.message||''));results.push({name,exitCode:r.status});if(r.status!==0)throw new Error(name+' failed; see local log')}
let started=false
try{
 run('init',join(bin,'initdb.exe'),['-D',data,'-U','checkout_fixture','--auth=trust','--encoding=UTF8','--no-locale'])
 writeFileSync(join(data,'pg_hba.conf'),'host all all 127.0.0.1/32 trust\n')
 run('start',join(bin,'pg_ctl.exe'),['-D',data,'-l',join(out,'server.log'),'-o',`-h 127.0.0.1 -p ${port}`,'-w','start']);started=true
 const pid=readFileSync(join(data,'postmaster.pid'),'utf8').split(/\r?\n/);if(Number(pid[3])!==port)throw new Error('Private port mismatch')
 const fixture=process.argv.includes('--monitor')?'apps/api/test/payment-monitor-postgres.integration.ts':'apps/api/test/checkout-postgres.integration.ts'
 run('checkout-integration',process.argv[2],['--no-env-file',fixture,'--private-cluster='+data],{
 NODE_ENV:'test',DATABASE_URL:`postgres://checkout_fixture@127.0.0.1:${port}/postgres`,DATABASE_SCHEMA:'public',DATABASE_SSL_MODE:'disable',
 JWT_SECRET:'private-cluster-checkout-fixture',PAYMENT_SAFETY_ENABLED:'true',STRIPE_SECRET_KEY:'sk_test_offline_fixture',STRIPE_WEBHOOK_SECRET:'whsec_offline_fixture'})
}finally{
 if(started || existsSync(join(data,'postmaster.pid')))run('stop',join(bin,'pg_ctl.exe'),['-D',data,'-m','immediate','-w','stop'])
 writeFileSync(join(out,'results.json'),JSON.stringify({out,port,privateCluster:true,hosted:false,migrationsExecuted:false,results},null,2));console.log(JSON.stringify({out,results}))
}
