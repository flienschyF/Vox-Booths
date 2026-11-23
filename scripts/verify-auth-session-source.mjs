// Read-only identity verification for this auth candidate; does not certify historical Phase2 reports anew.
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {verifySnapshot} from './mvp-snapshot.mjs'
import {entries,buildSource} from './verify-connect-manifests.mjs'
const root=resolve(import.meta.dirname,'..'),receipt=JSON.parse(readFileSync(process.argv[2],'utf8'))
const snapshot=verifySnapshot(receipt.snapshotManifest,root),gitFiles=entries(receipt.tree),source=buildSource(gitFiles)
if(source.sourceDigest!==receipt.sourceDigest||snapshot.digest!==receipt.snapshotDigest||gitFiles.length!==snapshot.files.length)throw Error('AUTH_SOURCE_IDENTITY_MISMATCH')
for(const f of snapshot.files)if(gitFiles.find(g=>g.file===f.file)?.sha256!==f.sha256)throw Error('AUTH_GIT_BLOB_MISMATCH '+f.file)
console.log(JSON.stringify({status:'PASS',tree:receipt.tree,sourceDigest:source.sourceDigest,snapshotDigest:snapshot.digest,files:gitFiles.length}))