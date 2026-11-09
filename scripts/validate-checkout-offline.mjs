// This runner has no database/provider execution mode. Children receive only OS essentials and synthetic settings.
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { createRequire } from 'node:module'
const root=resolve(import.meta.dirname,'..'), api=join(root,'apps/api'), web=join(root,'apps/web')
for(const dir of [root,api,web])if(readdirSync(dir).some(name=>/^\.env(?:\.|$)/.test(name)&&name!=='.env.example'))throw new Error('Offline checkout validation refuses environment files')
const env=Object.fromEntries(['SystemRoot','WINDIR','PATH','PATHEXT','TEMP','TMP','COMSPEC','LOCALAPPDATA'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]))
Object.assign(env,{NODE_ENV:'test',DATABASE_URL:'postgres://fixture:fixture@127.0.0.1:1/offline_only',DATABASE_SCHEMA:'public',DATABASE_SSL_MODE:'disable',JWT_SECRET:'phase16-offline-fixture-only',STRIPE_SECRET_KEY:'',STRIPE_WEBHOOK_SECRET:'',RESEND_API_KEY:'',NEXT_PUBLIC_API_URL:'',NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY:'',NEXT_TELEMETRY_DISABLED:'1'})
const logs=join(root,'tmp/validation-'+Date.now());mkdirSync(logs,{recursive:true})
const results=[]
function run(label,exe,args,cwd){const r=spawnSync(exe,args,{cwd,env,encoding:'utf8',windowsHide:true,timeout:180000,maxBuffer:16*1024*1024});const log=join(logs,label+'.log');writeFileSync(log,(r.stdout||'')+(r.stderr||'')+(r.error?'\n'+r.error.message:''));const result={label,exitCode:r.status,log};results.push(result);writeFileSync(join(logs,'results.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(result));return r.status===0}
const bun=process.argv[2];if(!bun)throw new Error('Pass the installed Bun executable path')
const focus=process.argv.includes('--focus'), browserOnly=process.argv.includes('--browser-only'), webOnly=process.argv.includes('--web-only')
if(!browserOnly){
const args=focus?['test','./test/checkout-safety.test.ts','./test/checkout-config.test.ts','./test/checkout-expiry-report.test.ts','./test/payment-safety.test.ts','./test/checkout-cors.test.ts']:JSON.parse(readFileSync(join(api,'package.json'),'utf8')).scripts['test:offline'].split(' ').slice(1).filter(a=>a!=='./test/checkout-cors.test.ts').concat('./test/checkout-cors.test.ts')
if(!webOnly)run('backend-offline',bun,['--no-env-file',...args],api)
if(!focus){const tsc=createRequire(join(root,'package.json')).resolve('typescript/bin/tsc');if(!webOnly)run('api-typecheck',process.execPath,[tsc,'--noEmit','-p',join(api,'tsconfig.json')],root);run('web-typecheck',process.execPath,[tsc,'--noEmit','--incremental','false','-p',join(web,'tsconfig.json')],root);run('shared-typecheck',process.execPath,[tsc,'--noEmit','-p',join(root,'packages/shared/tsconfig.json')],root);run('web-unit-contract',process.execPath,['--import','./tests/support/register-hooks.mjs','--test','tests/unit/*.test.mjs','tests/contract/*.test.mjs'],web)}}
if(process.argv.includes('--browser')&&!results.some(r=>r.exitCode!==0)){Object.assign(env,{NODE_ENV:'production',API_URL:'http://127.0.0.1:1',NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY:'pk_test_offline_fixture',VB_OFFLINE_BROWSER:'1'});const next=createRequire(join(root,'package.json')).resolve('next/dist/bin/next');if(run('web-build',process.execPath,[next,'build'],web))run('checkout-browser',process.execPath,['--test','--test-concurrency=1','tests/e2e/checkout-safety.test.mjs'],web)}
if(browserOnly){Object.assign(env,{NODE_ENV:'production',VB_OFFLINE_BROWSER:'1'});run('checkout-browser',process.execPath,['--test','--test-concurrency=1','tests/e2e/checkout-safety.test.mjs'],web)}
console.log(JSON.stringify({logs,allPassed:results.every(r=>r.exitCode===0)}));process.exitCode=results.some(r=>r.exitCode!==0)?1:0
