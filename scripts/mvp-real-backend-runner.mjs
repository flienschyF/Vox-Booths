// Offline mandatory gate: a new private loopback PG17 cluster, real HTTP API and actual frontend adapter.
// Real pinned migrations run ONLY on a new local cluster. A verified frozen source snapshot is required.
import {spawn,spawnSync,execFileSync} from 'node:child_process'
import {mkdirSync,writeFileSync,readFileSync,existsSync,openSync,closeSync,unlinkSync,rmdirSync} from 'node:fs'
import {resolve,join,isAbsolute} from 'node:path'
import {tmpdir,homedir} from 'node:os'
import {createHash,randomUUID} from 'node:crypto'
import {createServer} from 'node:net'
import {verifySnapshot} from './mvp-snapshot.mjs'
import {REVIEWED_M3,assertFreshCluster,assertLocalApi} from './mvp-gate-policy.mjs'
const root=resolve(import.meta.dirname,'..'),bun=process.argv[2],run=randomUUID(),out=join(root,'tmp','mvp-native-'+run),data=join(out,'cluster')
const phase2=process.argv[3]==='--phase2'
const frozen=verifySnapshot(process.env.MVP_SNAPSHOT_MANIFEST,root)
const bin=join(homedir(),'AppData','Local','VoxBazaar','tools','postgresql-17.11-5','pgsql','bin')
const env=Object.fromEntries(['SystemRoot','WINDIR','PATH','PATHEXT','TEMP','TMP','COMSPEC','LOCALAPPDATA'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]))
const hash=b=>createHash('sha256').update(b).digest('hex'),steps=[]
mkdirSync(out,{recursive:true});assertFreshCluster(out,data)
let server,started=false,migrationsExecuted=false,accountsDir,control,status='FAIL',phase='preflight',failure=null
function logRun(name,exe,args,extra={},cwd=root){
 phase=name;const r=spawnSync(exe,args,{cwd,env:{...env,...extra},encoding:'utf8',windowsHide:true,timeout:name==='real-browser-workflows'?300000:90000,maxBuffer:8*1024*1024})
 writeFileSync(join(out,name+'.log'),(r.stdout||'')+(r.stderr||'')+(r.error?'\nPROCESS_FAILED':''))
 steps.push({name,exitCode:r.status,log:name+'.log'});if(r.status!==0)throw Error('MVP_CHILD_FAILED')
 return r.stdout||''
}
const nap=ms=>new Promise(r=>setTimeout(r,ms))
async function finishServer(){
 if(!server)return
 if(server.exitCode===null){server.stdin.write('shutdown:'+run+'\n');server.stdin.end()
   const ended=await Promise.race([new Promise(r=>server.once('exit',()=>r(true))),nap(10000).then(()=>false)])
   if(!ended){server.kill();throw Error('API_SHUTDOWN_TIMEOUT')}
 }
 if(server.exitCode!==0||!existsSync(control.serverResult))throw Error('API_SHUTDOWN_FAILED')
 const summary=JSON.parse(readFileSync(control.serverResult,'utf8'))
 if(summary.status!=='PASS'||summary.externalAttempts!==0||summary.apiErrors!==0)throw Error('API_RESULT_FAILED')
 steps.push({name:'real-api-shutdown',exitCode:0,externalAttempts:0,apiErrors:0})
}
try{
 if(!(process.argv.length===3||process.argv.length===4&&phase2)||!bun||!isAbsolute(bun)||!existsSync(bun))throw Error('INSTALLED_BUN_REQUIRED')
 for(const dir of [root,join(root,'apps/api'),join(root,'apps/web')]){
   const {readdirSync}=await import('node:fs');if(readdirSync(dir).some(n=>/^\.env(?:\.|$)/.test(n)&&n!=='.env.example'))throw Error('ENV_FILES_REFUSED')
 }
 const head=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim()
 execFileSync('git',['merge-base','--is-ancestor',REVIEWED_M3,head],{cwd:root})
 const release=JSON.parse(readFileSync(join(root,'apps/api/db/pg17-release.json'),'utf8'))
 for(const [f,digest] of Object.entries(release.files))if(hash(readFileSync(join(bin,f)))!==digest)throw Error('POSTGRES_BINARY_HASH_MISMATCH')
 const pgPort=await new Promise((resolve,reject)=>{const s=createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const port=s.address().port;s.close(e=>e?reject(e):resolve(port))})})
 const webPort=await new Promise((resolve,reject)=>{const s=createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?reject(e):resolve(p))})})
 const apiPort=await new Promise((resolve,reject)=>{const s=createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?reject(e):resolve(p))})})
 accountsDir=join(tmpdir(),'voxbazaar-mvp-accounts-'+run);mkdirSync(accountsDir,{recursive:false,mode:0o700})
 control={run,data,pgPort,webPort,apiPort,adminUrl:'postgres://mvp_fixture_admin@127.0.0.1:'+pgPort+'/postgres',observerUrl:'postgres://mvp_observer@127.0.0.1:'+pgPort+'/postgres',accountsFile:join(accountsDir,'accounts.json'),readyFile:join(out,'api-ready.json'),serverResult:join(out,'api-result.json'),acceptanceResult:join(out,'acceptance-result.json'),workflowResult:join(out,'workflow-result.json'),browserResult:join(out,'browser-result.json'),phase2}
 const file=join(out,'control.json');writeFileSync(file,JSON.stringify(control),{mode:0o600})
 const serverEnv={NODE_ENV:'test',PUBLIC_API_URL:'http://127.0.0.1:'+apiPort,WEB_URL:'http://127.0.0.1:'+webPort,CORS_ORIGINS:'http://127.0.0.1:'+webPort,DATABASE_URL:'postgres://vb_app@127.0.0.1:'+pgPort+'/postgres',DATABASE_SCHEMA:'voxbazaar',DATABASE_SSL_MODE:'disable',JWT_SECRET:'mvp-local-synthetic-secret-never-production',ALLOW_UNPAID_TEST_ORDERS:'true',PAYMENT_SAFETY_ENABLED:'false',PAYMENT_MONITOR_ENABLED:'false',CHECKOUT_RATE_LIMIT_PER_IP:'1000',CHECKOUT_RATE_LIMIT_PER_IDENTITY:'1000',STRIPE_SECRET_KEY:'',STRIPE_WEBHOOK_SECRET:'',RESEND_API_KEY:'',S3_BUCKET:'',SHIPPO_API_KEY:''}
 logRun('init',join(bin,'initdb.exe'),['-D',data,'-U','mvp_fixture_admin','--auth=trust','--encoding=UTF8','--no-locale'])
 writeFileSync(join(data,'pg_hba.conf'),'host all all 127.0.0.1/32 trust\n')
 // Redirect native descriptors to files so child postgres cannot keep a captured startup pipe alive.
 phase='start';const startLog=openSync(join(out,'start.log'),'w')
 try{const r=spawnSync(join(bin,'pg_ctl.exe'),['-D',data,'-l',join(out,'postgres.log'),'-o','-h 127.0.0.1 -p '+pgPort,'-w','start'],{env,cwd:root,windowsHide:true,stdio:['ignore',startLog,startLog],timeout:30000});steps.push({name:'start',exitCode:r.status});if(r.status!==0)throw Error('POSTGRES_START_FAILED')}finally{closeSync(startLog)}
 started=true
 const pid=readFileSync(join(data,'postmaster.pid'),'utf8').split(/\r?\n/)
 if(Number(pid[3])!==pgPort||resolve(pid[1]).toLowerCase()!==resolve(data).toLowerCase())throw Error('POSTGRES_PID_MISMATCH')
 logRun('fixture',bun,['--no-env-file','apps/api/test/mvp-fixture.ts',file],{NODE_ENV:'test'})
 migrationsExecuted=true
 phase='api-start';const stdout=openSync(join(out,'api.log'),'w')
 server=spawn(bun,['--no-env-file','apps/api/test/mvp-server.ts',file],{cwd:root,env:{...env,...serverEnv},windowsHide:true,stdio:['pipe',stdout,stdout]});closeSync(stdout)
 for(let i=0;i<200&&!existsSync(control.readyFile);i++){if(server.exitCode!==null)throw Error('API_START_FAILED');await nap(50)}
 if(!existsSync(control.readyFile))throw Error('API_START_TIMEOUT')
 const ready=JSON.parse(readFileSync(control.readyFile,'utf8')),api=assertLocalApi(ready.url)
 if(ready.run!==run||ready.pid!==server.pid)throw Error('API_PROCESS_MISMATCH')
 logRun('acceptance',bun,['--no-env-file','apps/api/test/mvp-acceptance.ts',file],{NODE_ENV:'test',NEXT_PUBLIC_API_URL:api})
 const accepted=JSON.parse(readFileSync(control.acceptanceResult,'utf8'))
 if(accepted.status!=='PASS'||accepted.passed!==11||accepted.skipped!==0||accepted.externalAttempts!==0)throw Error('ACCEPTANCE_COUNTS')
 const webEnv={NODE_ENV:'test',VB_INTEGRATION_API_URL:api,VB_INTEGRATION_ACCOUNTS:control.accountsFile,VB_INTEGRATION_ALLOW_WRITES:'1',VB_MVP_ACCEPTANCE_REQUIRED:'1'}
 const tap=logRun('existing-real-backend',process.execPath,['--test','--test-reporter=tap','--test-concurrency=1','tests/integration/real-backend.test.mjs'],webEnv,join(root,'apps/web'))
 if(!/^# skipped 0\s*$/m.test(tap)||!/^# fail 0\s*$/m.test(tap)||!/^# pass 10\s*$/m.test(tap))throw Error('CRITICAL_TESTS_SKIPPED')
 if(phase2){
   logRun('real-api-workflows',bun,['--no-env-file','apps/api/test/mvp-workflows.ts',file],{NODE_ENV:'test',NEXT_PUBLIC_API_URL:api})
   const workflow=JSON.parse(readFileSync(control.workflowResult,'utf8'))
   if(workflow.status!=='PASS'||workflow.passed!==13||workflow.skipped!==0||workflow.externalAttempts!==0)throw Error('WORKFLOW_COUNTS')
   logRun('real-browser-workflows',process.execPath,['scripts/mvp-browser-workflows.mjs',file],{NODE_ENV:'test',API_URL:api,NEXT_PUBLIC_API_URL:'',NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY:'',NEXT_TELEMETRY_DISABLED:'1'})
   const browser=JSON.parse(readFileSync(control.browserResult,'utf8'));if(browser.status!=='PASS'||browser.passed!==26||browser.failed!==0||browser.skipped!==0||browser.pageErrors!==0||browser.providerAttempts!==0||!browser.webStopped)throw Error('BROWSER_FAILED')
 }
 logRun('security-acceptance',bun,['--no-env-file','apps/api/test/mvp-security-acceptance.ts',file],{NODE_ENV:'test',NEXT_PUBLIC_API_URL:api})
 const security=JSON.parse(readFileSync(join(out,'security-result.json'),'utf8'));if(security.status!=='PASS'||security.passed!==28||security.failed!==0||security.skipped!==0||security.externalAttempts!==0)throw Error('SECURITY_COUNTS')
 logRun('stripe-safety-postgres',bun,['--no-env-file','apps/api/test/stripe-safety-postgres.ts',file],{NODE_ENV:'test'})
 const stripeSafety=JSON.parse(readFileSync(join(out,'stripe-safety-postgres-result.json'),'utf8'));if(stripeSafety.status!=='PASS'||stripeSafety.passed!==12||stripeSafety.originalPassed!==8||stripeSafety.p1Passed!==4||stripeSafety.failed!==0||stripeSafety.skipped!==0||stripeSafety.externalAttempts!==0||stripeSafety.realProviderCalls!==0)throw Error('STRIPE_SAFETY_POSTGRES_FAILED')
 logRun('connect-safety-postgres',bun,['--no-env-file','apps/api/test/connect-safety-postgres.ts',file],{NODE_ENV:'test'})
 const connectSafety=JSON.parse(readFileSync(join(out,'connect-safety-postgres-result.json'),'utf8'))
 if(connectSafety.status!=='PASS'||connectSafety.passed!==58||connectSafety.failed!==0||connectSafety.skipped!==0||connectSafety.externalAttempts!==0||connectSafety.apiErrors!==0||connectSafety.realProviderCalls!==0)throw Error('CONNECT_SAFETY_POSTGRES_FAILED')
 // Prove required mode fails before any connection when configuration is absent.
 phase='negative-prerequisite';const negative=spawnSync(process.execPath,['--test','tests/integration/real-backend.test.mjs'],{cwd:join(root,'apps/web'),env:{...env,VB_MVP_ACCEPTANCE_REQUIRED:'1'},encoding:'utf8',timeout:10000})
 writeFileSync(join(out,'negative-prerequisite.log'),(negative.stdout||'')+(negative.stderr||''))
 if(negative.status===0||!((negative.stdout||'')+(negative.stderr||'')).includes('MVP_REQUIRED_PREREQUISITE'))throw Error('PREREQUISITE_FAILURE_NOT_ENFORCED')
 steps.push({name:'missing-prerequisite-must-fail',exitCode:0,expectedChildFailure:true})
 await finishServer();server=null
 status='PASS'
 writeFileSync(join(out,'source.json'),JSON.stringify({reviewedCommit:REVIEWED_M3,head,fixtureSha256:hash(readFileSync(join(root,'apps/api/test/mvp-fixture.ts'))),migrationManifestSha256:hash(readFileSync(join(root,'apps/api/db/migrations/manifest.json'))),snapshotDigest:frozen.digest,schemaProfile:'real migrations 0001-0007; exact vb_app grants; local test identity SELECT only',postgresVersion:release.postgresVersion,postgresArchiveSha256:release.archiveSha256,apiRole:'vb_app',observerRole:'mvp_observer',sourceHashes:Object.fromEntries(execFileSync('git',['ls-files','--modified','--others','--exclude-standard'],{cwd:root,encoding:'utf8'}).trim().split('\n').filter(Boolean).map(f=>[f,hash(readFileSync(join(root,f)))]))},null,2))
}catch{failure=phase;status='FAIL'}finally{
 try{if(server)await finishServer()}catch{status='FAIL';failure=failure||'api-cleanup'}
 try{if(started||existsSync(join(data,'postmaster.pid'))){const pid=readFileSync(join(data,'postmaster.pid'),'utf8').split(/\r?\n/);if(resolve(pid[1]).toLowerCase()!==resolve(data).toLowerCase()||Number(pid[3])!==control.pgPort)throw Error('CLEANUP_IDENTITY');logRun('stop',join(bin,'pg_ctl.exe'),['-D',data,'-m','fast','-w','stop'])}}catch{status='FAIL';failure='postgres-cleanup'}
 if(existsSync(join(data,'postmaster.pid'))){status='FAIL';failure='cluster-still-running'}
 try{if(accountsDir){const f=join(accountsDir,'accounts.json');if(existsSync(f))unlinkSync(f);rmdirSync(accountsDir)}}catch{status='FAIL';failure='synthetic-account-cleanup'}
 try{verifySnapshot(process.env.MVP_SNAPSHOT_MANIFEST,root)}catch{status='FAIL';failure='snapshot-changed'}
 const result={status,snapshotDigest:frozen.digest,phase2,reviewedCommit:REVIEWED_M3,run,steps,failure,hostedConnections:false,providerCalls:0,migrationsExecuted,localOnly:true,clusterStopped:!existsSync(join(data,'postmaster.pid')),evidence:out}
 writeFileSync(join(out,'results.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));process.exitCode=status==='PASS'?0:1
}
