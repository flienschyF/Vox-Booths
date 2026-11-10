import {readFileSync,writeFileSync,mkdirSync,existsSync,readdirSync,symlinkSync,chmodSync,lstatSync,realpathSync,openSync,closeSync} from 'node:fs'
import {resolve,join,dirname,relative,sep} from 'node:path'
import {createHash} from 'node:crypto'
import {execFileSync,spawnSync} from 'node:child_process'
import {createRequire} from 'node:module'
export const sha256=bytes=>createHash('sha256').update(bytes).digest('hex')
const git=(root,...args)=>execFileSync('git',['-c','safe.directory='+root,...args],{cwd:root,encoding:'utf8',env:{...process.env,GIT_OPTIONAL_LOCKS:'0'},maxBuffer:32*1024*1024}).trim()
const names=root=>[...new Set(git(root,'ls-files','-z','--cached','--others','--exclude-standard').split('\0').filter(Boolean))].sort()
function path(root,file){const p=resolve(root,file);if(!p.startsWith(resolve(root)+sep)||lstatSync(p).isSymbolicLink())throw Error('UNSAFE_SNAPSHOT_FILE');return p}
export function verifySnapshot(file,root){
 const m=JSON.parse(readFileSync(file,'utf8')),digest=sha256(JSON.stringify({head:m.head,files:m.files}))
 if(m.digest!==digest||git(root,'rev-parse','HEAD')!==m.head)throw Error('SNAPSHOT_IDENTITY')
 const actual=names(root).filter(f=>existsSync(join(root,f)))
 if(JSON.stringify(actual)!==JSON.stringify(m.files.map(f=>f.file)))throw Error('SNAPSHOT_FILESET_CHANGED')
 for(const f of m.files)if(sha256(readFileSync(path(root,f.file)))!==f.sha256)throw Error('SNAPSHOT_SOURCE_CHANGED '+f.file)
 return m
}
function cleanDependencies(snapshot,folder){
 const stamp=join(folder,'clean-dependencies.json'),modules=join(snapshot,'node_modules'),lockSha256=sha256(readFileSync(join(snapshot,'pnpm-lock.yaml')))
 const inside=p=>{const actual=realpathSync(p);if(!actual.toLowerCase().startsWith((resolve(snapshot)+sep).toLowerCase()))throw Error('EXTERNAL_DEPENDENCY_RESOLUTION');return actual}
 if(existsSync(modules)&&lstatSync(modules).isSymbolicLink())throw Error('CLEAN_INSTALL_REFUSES_LINKED_MODULES')
 if(!existsSync(stamp)){
  const command=execFileSync('where.exe',['pnpm.cmd'],{encoding:'utf8'}).trim().split(/\r?\n/)[0],cli=join(dirname(command),'node_modules/pnpm/bin/pnpm.cjs')
  const version=execFileSync(process.execPath,[cli,'--version'],{encoding:'utf8'}).trim(),expected=JSON.parse(readFileSync(join(snapshot,'package.json'),'utf8')).packageManager
  if('pnpm@'+version!==expected)throw Error('PNPM_VERSION_MISMATCH')
  const store=join(folder,'clean-store'),userConfig=join(folder,'clean-user.npmrc');writeFileSync(userConfig,'')
  const env=Object.fromEntries(['SystemRoot','WINDIR','PATH','PATHEXT','TEMP','TMP','COMSPEC','LOCALAPPDATA'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]))
  Object.assign(env,{CI:'true',NPM_CONFIG_USERCONFIG:userConfig,NPM_CONFIG_REGISTRY:'https://registry.npmjs.org',NEXT_TELEMETRY_DISABLED:'1'})
  const args=['install','--frozen-lockfile','--ignore-scripts','--store-dir',store,'--package-import-method=copy','--reporter=append-only','--filter','voxbazaar','--filter','@voxbazaar/api','--filter','@voxbazaar/web','--filter','@voxbazaar/shared']
  const log=join(folder,'clean-install-'+Date.now()+'.log'),fd=openSync(log,'w');let result
  try{result=spawnSync(process.execPath,[cli,...args],{cwd:snapshot,env,windowsHide:true,stdio:['ignore',fd,fd],timeout:600000})}finally{closeSync(fd)}
  if(result.status!==0)throw Error('CLEAN_INSTALL_FAILED; see '+log)
  if(sha256(readFileSync(join(snapshot,'pnpm-lock.yaml')))!==lockSha256)throw Error('LOCKFILE_CHANGED')
  writeFileSync(stamp,JSON.stringify({pnpm:version,node:process.version,lockSha256,store,log,args,isolatedStore:true,lifecycleScripts:false},null,2))
 }
 const record=JSON.parse(readFileSync(stamp,'utf8'));if(record.lockSha256!==lockSha256)throw Error('CLEAN_LOCK_IDENTITY')
 const require=createRequire(join(snapshot,'apps/web/package.json')),resolved={}
 for(const name of ['next','react','playwright-core','typescript'])resolved[name]=inside(require.resolve(name))
 for(const app of ['api','web'])inside(join(snapshot,'apps',app,'node_modules/@voxbazaar/shared'))
 inside(modules);writeFileSync(join(folder,'dependency-resolution.json'),JSON.stringify({clean:true,modulesAreDirectory:!lstatSync(modules).isSymbolicLink(),resolved,lockSha256},null,2))
}
export function createSnapshot(root){
 const clean=process.env.MVP_CLEAN_DEPENDENCIES==='1'
 for(const dir of [root,join(root,'apps/api'),join(root,'apps/web')])if(readdirSync(dir).some(f=>/^\.env(?:\.|$)/.test(f)&&f!=='.env.example'))throw Error('ENV_FILES_REFUSED')
 const head=git(root,'rev-parse','HEAD'),listed=names(root),buffers=listed.filter(f=>existsSync(join(root,f))).map(file=>({file,bytes:readFileSync(path(root,file))})),files=buffers.map(({file,bytes})=>({file,sha256:sha256(bytes)})),digest=sha256(JSON.stringify({head,files}))
 // Capture inputs before execution; do not silently accept an edit made while copying.
 if(git(root,'rev-parse','HEAD')!==head||JSON.stringify(names(root))!==JSON.stringify(listed))throw Error('SOURCE_CHANGED_DURING_CAPTURE')
 for(const f of files)if(sha256(readFileSync(path(root,f.file)))!==f.sha256)throw Error('SOURCE_CHANGED_DURING_CAPTURE')
 const folder=join(root,'tmp/mvp-snapshots',digest),snapshot=join(folder,'source'),manifest=join(folder,'manifest.json')
 if(existsSync(folder)){verifySnapshot(manifest,snapshot);if(clean)cleanDependencies(snapshot,folder);return {folder,root:snapshot,manifest,digest}}
 mkdirSync(folder,{recursive:true})
 execFileSync('git',['clone','--shared','--no-checkout','--quiet',root,snapshot],{encoding:'utf8'})
 git(snapshot,'checkout','--detach','--quiet',head)
 // A deleted tracked source is refused rather than silently resurrected from HEAD.
 if(buffers.length!==listed.length)throw Error('SNAPSHOT_DELETED_INPUT_UNSUPPORTED')
 for(const {file,bytes}of buffers){const p=join(snapshot,file);mkdirSync(dirname(p),{recursive:true});writeFileSync(p,bytes);chmodSync(p,0o444)}
 if(!clean){
  symlinkSync(join(root,'node_modules'),join(snapshot,'node_modules'),'junction')
  for(const app of ['api','web']){const p=join(snapshot,'apps',app,'node_modules/@voxbazaar');mkdirSync(p,{recursive:true});symlinkSync(join(snapshot,'packages/shared'),join(p,'shared'),'junction')}
 }
 writeFileSync(manifest,JSON.stringify({head,files,digest,profile:'baseline plus complete captured source; read-only source files; build outputs excluded'},null,2));chmodSync(manifest,0o444)
 verifySnapshot(manifest,snapshot)
 if(clean)cleanDependencies(snapshot,folder)
 return {folder,root:snapshot,manifest,digest}
}
