import {test,expect,afterAll} from 'bun:test'
import {readFileSync,writeFileSync,mkdtempSync,unlinkSync,rmdirSync,existsSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {verifySnapshot} from '../../../scripts/mvp-snapshot.mjs'

// Test altered manifests against actual repository bytes; never mutate the source being tested.
const root=resolve(import.meta.dirname,'../../..'),folder=mkdtempSync(join(tmpdir(),'mvp-snapshot-test-')),file=join(folder,'manifest.json')
const git=(...args:string[])=>execFileSync('git',['-c','safe.directory='+root,...args],{cwd:root,encoding:'utf8',env:{...process.env,GIT_OPTIONAL_LOCKS:'0'}}).trim()
const hash=(value:any)=>createHash('sha256').update(value).digest('hex'),head=git('rev-parse','HEAD')
const files=[...new Set(git('ls-files','-z','--cached','--others','--exclude-standard').split('\0').filter(Boolean))].sort().filter(f=>existsSync(join(root,f))).map(f=>({file:f,sha256:hash(readFileSync(join(root,f)))}))
function manifest(entries=files){return {head,files:entries,digest:hash(JSON.stringify({head,files:entries}))}}
function check(m:any){writeFileSync(file,JSON.stringify(m));return ()=>verifySnapshot(file,root)}
afterAll(()=>{if(existsSync(file))unlinkSync(file);rmdirSync(folder)})
test('snapshot verifies the exact captured repository bytes',()=>expect(check(manifest())().digest).toBe(manifest().digest))
test('snapshot rejects manifest digest tampering',()=>expect(check({...manifest(),digest:'0'.repeat(64)})).toThrow('SNAPSHOT_IDENTITY'))
test('snapshot rejects a rehashed manifest with different source bytes',()=>{const entries=files.map((f,i)=>i===0?{...f,sha256:'0'.repeat(64)}:f);expect(check(manifest(entries))).toThrow('SNAPSHOT_SOURCE_CHANGED')})
test('snapshot rejects omission of a captured input',()=>expect(check(manifest(files.slice(1)))).toThrow('SNAPSHOT_FILESET_CHANGED'))
