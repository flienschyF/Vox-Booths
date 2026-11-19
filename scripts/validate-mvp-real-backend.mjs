// Mandatory acceptance runs only from a pre-hashed, read-only content-addressed source snapshot.
import {resolve,join} from 'node:path'
import {writeFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {createSnapshot,verifySnapshot} from './mvp-snapshot.mjs'
const root=resolve(import.meta.dirname,'..')
if(!process.argv[2]||process.argv.length>4||process.argv[3]&&process.argv[3]!=='--phase2')throw Error('PASS_INSTALLED_BUN_PATH')
const snapshot=createSnapshot(root)
const env=Object.fromEntries(['SystemRoot','WINDIR','PATH','PATHEXT','TEMP','TMP','COMSPEC','LOCALAPPDATA'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]))
const r=spawnSync(process.execPath,[join(snapshot.root,'scripts/mvp-real-backend-runner.mjs'),process.argv[2],'--phase2'],{cwd:snapshot.root,env:{...env,MVP_SNAPSHOT_MANIFEST:snapshot.manifest},windowsHide:true,stdio:'inherit',timeout:600000})
let integrity=true;try{verifySnapshot(snapshot.manifest,snapshot.root)}catch{integrity=false}
const result={status:r.status===0&&integrity?'PASS':'FAIL',snapshotDigest:snapshot.digest,manifest:snapshot.manifest,source:snapshot.root,integrityAfter:integrity,childExitCode:r.status}
writeFileSync(join(snapshot.folder,'gate-result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));process.exitCode=result.status==='PASS'?0:1
