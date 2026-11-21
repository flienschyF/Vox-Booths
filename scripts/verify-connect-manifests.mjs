import {readFileSync,writeFileSync,mkdirSync,lstatSync} from 'node:fs'
import {resolve,join,sep} from 'node:path'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
export const BASELINE='c25dfb0f8cab772537f8101be6f9de88610575b4'
const root=resolve(fileURLToPath(new URL('..',import.meta.url)))
export const GENERATED=['docs/STRIPE_CONNECT_PHASE2_EVIDENCE.json','docs/STRIPE_CONNECT_PHASE2_FILES.json','docs/STRIPE_CONNECT_PHASE2_REVIEW.md','docs/STRIPE_CONNECT_PHASE2_SOURCE_MANIFEST.json']
export const SCOPE=[
'apps/api/.env.example','apps/api/package.json','apps/api/src/lib/connect-onboarding.ts','apps/api/src/lib/connect-policy.ts','apps/api/src/lib/connect-recovery-policy.ts','apps/api/src/lib/connect-store.ts','apps/api/src/lib/env.ts','apps/api/src/lib/services.ts','apps/api/src/lib/stripe-webhooks.ts','apps/api/src/routes/seller.ts','apps/api/test/connect-restart-probe.ts','apps/api/test/connect-safety-postgres.ts','apps/api/test/connect-safety.cases.ts','apps/api/test/connect-safety.test.ts','apps/api/test/connect-transport.cases.ts','apps/api/test/shop-status.cases.ts','docs/API_CONTRACT.md',...GENERATED,'docs/database/proposals/CONNECT_ONBOARDING_OPERATIONS.sql.draft.txt','scripts/mvp-real-backend-runner.mjs','scripts/mvp-seller-admin-browser.mjs','scripts/verify-connect-manifests.mjs'].sort()
export const sha256=b=>createHash('sha256').update(b).digest('hex')
const blob=b=>createHash('sha1').update(Buffer.from('blob '+b.length+'\0')).update(b).digest('hex')
const git=(args,opts={})=>execFileSync('git',args,{cwd:root,env:{...process.env,GIT_OPTIONAL_LOCKS:'0'},maxBuffer:64*1024*1024,...opts})
const text=(args,opts={})=>git(args,{encoding:'utf8',...opts}).trim()
const sourceFile=GENERATED[3],filesFile=GENERATED[1]
function safe(file){
 const p=resolve(root,file)
 if(!p.startsWith(root+sep)||lstatSync(p).isSymbolicLink()||/(^|\/)\.env($|\.(?!example$))/.test(file))throw Error('UNSAFE_FILE '+file)
 return p
}
export function entries(revision,extraEnv={}){
 if(revision){
  return git(['ls-tree','-r','-z',revision],{env:{...process.env,...extraEnv}}).toString().split('\0').filter(Boolean).map(line=>{
   const m=/^100644 blob ([a-f0-9]{40})\t(.+)$/.exec(line)
   if(!m)throw Error('UNSUPPORTED_TREE_ENTRY '+line)
   const bytes=git(['cat-file','blob',m[1]],{env:{...process.env,...extraEnv}})
   if(blob(bytes)!==m[1])throw Error('BLOB_MISMATCH')
   return {file:m[2],sha256:sha256(bytes),gitBlobOid:m[1],bytes}
  })
 }
 const names=[...new Set(git(['ls-files','-z','--cached','--others','--exclude-standard']).toString().split('\0').filter(Boolean))].sort()
 const oids=git(['hash-object','--stdin-paths'],{input:names.map(f=>JSON.stringify(f)).join('\n')+'\n'}).toString().trim().split(/\r?\n/)
 if(oids.length!==names.length)throw Error('HASH_COUNT')
 return names.map((file,index)=>{
  const raw=readFileSync(safe(file))
  const oid=oids[index]
  const lf=Buffer.from(raw.toString('latin1').replace(/\r\n/g,'\n'),'latin1')
  const bytes=blob(raw)===oid?raw:blob(lf)===oid?lf:null
  if(!bytes)throw Error('UNSUPPORTED_CLEAN_FILTER '+file)
  if(SCOPE.includes(file)&&(raw.includes(13)||!raw.equals(bytes)))throw Error('SCOPED_FILE_NOT_NORMALIZED '+file)
  return {file,sha256:sha256(bytes),gitBlobOid:oid,bytes}
 })
}
const sorted=items=>items.toSorted((a,b)=>a.file<b.file?-1:a.file>b.file?1:0)
const plain=items=>sorted(items).map(({file,sha256,gitBlobOid})=>({file,sha256,gitBlobOid}))
export function buildSource(items){
 const files=plain(items.filter(f=>!GENERATED.includes(f.file)))
 return {format:'git-normalized-sha256-v2',baseline:BASELINE,excludedGeneratedReports:GENERATED,sourceDigest:sha256(JSON.stringify({baseline:BASELINE,files})),files}
}
export function buildFiles(items){
 const files=plain(items.filter(f=>SCOPE.includes(f.file)&&f.file!==filesFile))
 return {format:'git-normalized-sha256-v2',baseline:BASELINE,sourceDigest:buildSource(items).sourceDigest,scopeCount:SCOPE.length,hashedFiles:files.length,selfExcluded:filesFile,patchFilesDigest:sha256(JSON.stringify(files)),files}
}
function exact(a,b,label){if(JSON.stringify(a)!==JSON.stringify(b))throw Error(label)}
export function verify(items,sourceOnly=false){
 const lookup=file=>JSON.parse(items.find(f=>f.file===file)?.bytes.toString()||'null')
 exact(lookup(sourceFile),buildSource(items),'SOURCE_MANIFEST_MISMATCH')
 if(!sourceOnly)exact(lookup(filesFile),buildFiles(items),'FILES_MANIFEST_MISMATCH')
 return {sourceDigest:buildSource(items).sourceDigest,scopeCount:SCOPE.length,files:items.length,sourceOnly}
}
function assertScope(){
 const changed=[...new Set([...git(['diff','--name-only',BASELINE]).toString().trim().split(/\r?\n/),...git(['ls-files','--others','--exclude-standard']).toString().trim().split(/\r?\n/)])].filter(Boolean)
 if(changed.some(f=>!SCOPE.includes(f)))throw Error('UNEXPECTED_SCOPE '+changed.filter(f=>!SCOPE.includes(f)).join(','))
 // Verification must also work after a future owner-authorized commit of this exact scope.
 text(['merge-base','--is-ancestor',BASELINE,'HEAD'])
}
const write=(file,obj)=>writeFileSync(join(root,file),JSON.stringify(obj,null,2)+'\n')
export function proveTree(){
 assertScope()
 const common=resolve(root,text(['rev-parse','--git-common-dir'])),actualIndex=resolve(root,text(['rev-parse','--git-path','index']))
 const before=sha256(readFileSync(actualIndex)),folder=join(root,'tmp','connect-git-proof-'+Date.now()),objects=join(folder,'objects')
 mkdirSync(objects,{recursive:true})
 const proofEnv={...process.env,GIT_INDEX_FILE:join(folder,'index'),GIT_OBJECT_DIRECTORY:objects,GIT_ALTERNATE_OBJECT_DIRECTORIES:join(common,'objects')}
 text(['read-tree',BASELINE],{env:proofEnv})
 for(const file of SCOPE){
  const oid=text(['hash-object','-w','--path='+file,'--stdin'],{input:readFileSync(safe(file)),env:proofEnv})
  text(['update-index','--add','--cacheinfo','100644',oid,file],{env:proofEnv})
 }
 const tree=text(['write-tree'],{env:proofEnv}),result=verify(entries(tree,proofEnv))
 if(sha256(readFileSync(actualIndex))!==before)throw Error('REAL_INDEX_CHANGED')
 const receipt={...result,tree,actualIndexUnchanged:true,noCommitCreated:true,objects,alternateObjects:join(common,'objects'),sourceManifestSha256:sha256(readFileSync(join(root,sourceFile))),filesManifestSha256:sha256(readFileSync(join(root,filesFile)))}
 writeFileSync(join(folder,'proof.json'),JSON.stringify(receipt,null,2)+'\n')
 return {...receipt,receipt:join(folder,'proof.json')}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 assertScope()
 const revision=process.argv.find(a=>a.startsWith('--revision='))?.slice(11)
 if(process.argv.includes('--write-source')){write(sourceFile,buildSource(entries()));console.log(JSON.stringify(verify(entries(),true)))}
 else if(process.argv.includes('--write-files')){verify(entries(),true);write(filesFile,buildFiles(entries()));console.log(JSON.stringify(verify(entries())))}
 else if(process.argv.includes('--prove-tree'))console.log(JSON.stringify(proveTree()))
 else console.log(JSON.stringify(verify(entries(revision),process.argv.includes('--source-only'))))
}
