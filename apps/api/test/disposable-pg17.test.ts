import { test, expect, describe } from 'bun:test'
import { main as migrationMain } from '../db/migrate'
import { main as seedMain } from '../db/seed'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { assertPg17DatabaseWrite, verifyPg17Connection, credentialDigest, POSTGRES17_BIN, POSTGRES17_RELEASE, type Pg17Probe } from '../db/safety-pg17'
const run='0123456789abcdef0123456789abcdef'
function fixture() {
  const root=join(tmpdir(),'voxbazaar-pg17-native-'+run),data=join(root,'cluster'),file=join(root,'evidence.json')
  const record={format:'voxbazaar-disposable-pg17-v1',postgresMajor:17,binaryArchiveSha256:POSTGRES17_RELEASE.archiveSha256,run,systemIdentifier:'7703824583479786356',host:'::1',port:55432,
    dataDirectory:data,database:'vb_pg17_disposable_'+run.slice(0,12),credentialHashes:{vb_app:credentialDigest('synthetic-runtime'),vb_migrator:credentialDigest('synthetic-migrator')}}
  const files=new Map<string,string>()
  const enroll=()=>{files.set(file,JSON.stringify(record));files.set(join(data,'voxbazaar-disposable.json'),JSON.stringify({
    run,systemIdentifier:record.systemIdentifier,enrollmentSha256:credentialDigest(files.get(file)!)}))}
  enroll();files.set(join(data,'postmaster.pid'),['1234',data,'1793680000','55432'].join('\n'))
  const commands:string[]=[]
  const io:Pg17Probe={hash:p=>{const key=p.replace(/\\/g,'/').split('/').at(-1)!;const expected=(POSTGRES17_RELEASE.files as Record<string,string>)[key];if(!expected)throw new Error('Unknown binary');return expected},read:p=>{if(!files.has(p))throw new Error('ENOENT');return files.get(p)!},
    canonical:p=>p,absentGit:()=>{},command:(exe,args)=>{
      commands.push(exe+' '+args.join(' '))
      if(exe.endsWith('pg_controldata.exe'))return 'Database system identifier: 7703824583479786356\nDatabase cluster state: in production\n'
      if(exe.endsWith('postgres.exe'))return args[0]==='--version'?'postgres (PostgreSQL) 17.11\n':args.at(-1)==='port'?'55432\n':'::1\n'
      if(exe==='powershell.exe')return JSON.stringify({ProcessId:1234,ExecutablePath:join(POSTGRES17_BIN,'postgres.exe'),CommandLine:'postgres.exe -D "'+data+'"'})
      if(exe==='netstat.exe')return 'TCP [::1]:55432 [::]:0 LISTENING 1234\nTCP 0.0.0.0:5432 0.0.0.0:0 LISTENING 9999'
      throw new Error('Unexpected native command')
    }}
  const env={NODE_ENV:'test',LOCAL_DISPOSABLE_TEST:'true',DATABASE_SCHEMA:'voxbazaar',DISPOSABLE_DATABASE_NAME:record.database,
    DISPOSABLE_DATABASE_EVIDENCE:file,LOCAL_DATABASE_WRITE_APPROVAL:'seed:'+record.database,
    DATABASE_URL:'postgres://vb_app:synthetic-runtime@[::1]:55432/'+record.database,
    MIGRATION_DATABASE_URL:'postgres://vb_migrator:synthetic-migrator@[::1]:55432/'+record.database}
  return {root,data,file,files,record,enroll,io,env,commands}
}
describe('PG17 separate Windows-native disposable target verification (offline native/SQL models)',()=>{
  test.each(['seed','integration','migration'] as const)('%s requires the complete enrolled native chain',action=>{
    const f=fixture();f.env.LOCAL_DATABASE_WRITE_APPROVAL=action+':'+f.record.database
    expect(assertPg17DatabaseWrite(f.env,action,f.io)).toMatchObject({database:f.record.database,pid:1234,port:55432,systemIdentifier:f.record.systemIdentifier,
      role:action==='migration'?'vb_migrator':'vb_app'})
  })
  test.each([
    {NODE_ENV:'development'},{NODE_ENV:'production'},{NODE_ENV:undefined},{LOCAL_DISPOSABLE_TEST:undefined},
    {DISPOSABLE_DATABASE_EVIDENCE:undefined},{DISPOSABLE_DATABASE_EVIDENCE:'relative/evidence.json'},
    {DISPOSABLE_DATABASE_NAME:'voxbazaar'},{LOCAL_DATABASE_WRITE_APPROVAL:'true'},{DATABASE_SCHEMA:'public'},
    {DATABASE_CONNECTION_MODE:'session'},{STRIPE_SECRET_KEY:'synthetic'},{STRIPE_WEBHOOK_SECRET:'synthetic'},
    {RESEND_API_KEY:'synthetic'},{S3_BUCKET:'synthetic'},{S3_ACCESS_KEY_ID:'synthetic'},{S3_SECRET_ACCESS_KEY:'synthetic'},
  ])('an opt-in or environment change alone cannot authorize: %p',extra=>{
    const f=fixture();expect(()=>assertPg17DatabaseWrite({...f.env,...extra},'seed',f.io)).toThrow('no writes authorized')
  })
  test.each(['localhost','127.0.0.1','remote.example.test','db.synthetic.supabase.co','voxbazaar.com'])('unknown/hosted/unrecorded host %s is rejected before native probing',host=>{
    const f=fixture();expect(()=>assertPg17DatabaseWrite({...f.env,DATABASE_URL:'postgres://vb_app:synthetic-runtime@'+host+':55432/'+f.record.database},'seed',f.io)).toThrow()
    expect(f.commands).toHaveLength(0)
  })
  test.each(['5432','6543','55433'])('changing only port to %s cannot authorize',port=>{
    const f=fixture();expect(()=>assertPg17DatabaseWrite({...f.env,DATABASE_URL:f.env.DATABASE_URL.replace('55432',port)},'seed',f.io)).toThrow()
  })
  test.each(['?sslmode=disable','?host=remote.example.test','?options=-c%20role=postgres'])('URL overrides %s confer no authority',suffix=>{
    const f=fixture();expect(()=>assertPg17DatabaseWrite({...f.env,DATABASE_URL:f.env.DATABASE_URL+suffix},'seed',f.io)).toThrow()
  })
  test('unknown or missing credentials are rejected even for the enrolled host/port',()=>{
    const f=fixture()
    for(const password of ['unknown',''])expect(()=>assertPg17DatabaseWrite({...f.env,DATABASE_URL:f.env.DATABASE_URL.replace('synthetic-runtime',password)},'seed',f.io)).toThrow()
  })
  test.each(['systemIdentifier','run','dataDirectory','port','database','format'])('altering enrollment field %s without independent data marker cannot authorize',key=>{
    const f=fixture();f.files.set(f.file,JSON.stringify({...f.record,[key]:'tampered'}))
    expect(()=>assertPg17DatabaseWrite(f.env,'seed',f.io)).toThrow()
  })
  test.each(['record missing','marker missing','pid missing','malformed JSON','unmatched marker','Git checkout','filesystem EACCES','filesystem EIO',
    'wrong system ID','server stopped','wrong PG version','wildcard config','wrong configured port','foreign executable','foreign data','foreign PID',
    'foreign listener','wildcard listener','extra listener','ambiguous processes','process lookup denied'])('%s fails closed',fault=>{
    const f=fixture(),native=f.io.command
    if(fault==='record missing')f.files.delete(f.file)
    if(fault==='marker missing')f.files.delete(join(f.data,'voxbazaar-disposable.json'))
    if(fault==='pid missing')f.files.delete(join(f.data,'postmaster.pid'))
    if(fault==='malformed JSON')f.files.set(f.file,'{')
    if(fault==='unmatched marker')f.files.set(join(f.data,'voxbazaar-disposable.json'),'{}')
    if(fault==='Git checkout')f.io.absentGit=()=>{throw new Error('Git checkout')}
    if(fault.startsWith('filesystem'))f.io.read=()=>{throw new Error(fault+' PRIVATE_SECRET')}
    f.io.command=(exe,args)=>{
      const output=native(exe,args)
      if(fault==='wrong system ID'&&exe.endsWith('pg_controldata.exe'))return output.replace('7703824583479786356','7703824583479786357')
      if(fault==='server stopped'&&exe.endsWith('pg_controldata.exe'))return output.replace('in production','shut down')
      if(fault==='wrong PG version'&&args[0]==='--version')return 'postgres (PostgreSQL) 16.15'
      if(fault==='wildcard config'&&args.at(-1)==='listen_addresses')return '*'
      if(fault==='wrong configured port'&&args.at(-1)==='port')return '5432'
      if(exe==='powershell.exe'){
        if(fault==='process lookup denied')throw new Error('EACCES PRIVATE_SECRET')
        if(fault==='ambiguous processes')return '[]'
        const info=JSON.parse(output)
        if(fault==='foreign executable')info.ExecutablePath='C:/Windows/foreign.exe'
        if(fault==='foreign data')info.CommandLine='postgres -D "C:/shared"'
        if(fault==='foreign PID')info.ProcessId=9876
        return JSON.stringify(info)
      }
      if(exe==='netstat.exe'){
        if(fault==='foreign listener')return output.replace('55432 [::]:0 LISTENING 1234','55432 [::]:0 LISTENING 9876')
        if(fault==='wildcard listener')return output.replace('[::1]:55432','[::]:55432')
        if(fault==='extra listener')return output+'\nTCP 0.0.0.0:55432 0.0.0.0:0 LISTENING 1234'
      }
      return output
    }
    expect(()=>assertPg17DatabaseWrite(f.env,'seed',f.io)).toThrow('no writes authorized')
    try{assertPg17DatabaseWrite(f.env,'seed',f.io)}catch(e:any){expect(e.message).not.toContain('PRIVATE_SECRET')}
  })
  const row={role:'vb_app',login:'vb_app',database:'vb_pg17_disposable_'+run.slice(0,12),host:'::1/128',port:55432,version:170011,started:'1793680000'}
  test('SQL identity is read-only and must match enrolled native postmaster start time',async()=>{
    const f=fixture(),target=assertPg17DatabaseWrite(f.env,'seed',f.io)
    await expect(verifyPg17Connection({unsafe:async q=>{expect(q.startsWith('select ')).toBe(true);return [row]}},target)).resolves.toBeUndefined()
  })
  test.each([{role:'postgres'},{login:'vb_migrator'},{database:'postgres'},{host:'127.0.0.1'},{host:'remote'},{port:5432},
    {version:160015},{version:NaN},{started:'0'},{started:'NaN'}])('SQL target mismatch %p denies all subsequent writes',async extra=>{
    const f=fixture(),target=assertPg17DatabaseWrite(f.env,'seed',f.io)
    await expect(verifyPg17Connection({unsafe:async()=>[{...row,...extra}]},target)).rejects.toThrow('no writes authorized')
  })
})

test('migration and seed apply refuse a port/opt-in without enrollment before SQL import', async()=>{
 const f=fixture();const e={...f.env,DISPOSABLE_DATABASE_EVIDENCE:undefined};
 await expect(migrationMain(['--apply','--confirm-reviewed-migrations'],e)).rejects.toThrow('no writes authorized');
 await expect(seedMain(['--apply','--credentials-file=C:/private/never-written.json'],e)).rejects.toThrow('no writes authorized');
})

test.each(['root','evidence','data'])('junction/symlink escape through %s fails closed',field=>{
 const f=fixture();const escaped=field==='root'?f.root:field==='evidence'?f.file:f.data;
 f.io.canonical=p=>p===escaped?'C:/shared/outside':p;
 expect(()=>assertPg17DatabaseWrite(f.env,'seed',f.io)).toThrow('no writes authorized');
})

describe('PG17 binary/profile identity cannot be authorized by an environment flag',()=>{
  test.each(['postgres.exe','pg_controldata.exe',Object.keys(POSTGRES17_RELEASE.files).find(x=>x.endsWith('.dll'))!])('tampered or missing pinned %s is refused before executing tools',name=>{
    const f=fixture(),hash=f.io.hash
    f.io.hash=p=>p.endsWith(name)?'0'.repeat(64):hash(p)
    expect(()=>assertPg17DatabaseWrite(f.env,'seed',f.io)).toThrow('no writes authorized')
    expect(f.commands).toEqual([])
  })
  test.each(['postgresMajor','binaryArchiveSha256'])('a forged %s is refused even with a matching enrollment marker',field=>{
    const f=fixture();(f.record as any)[field]='forged';f.enroll()
    expect(()=>assertPg17DatabaseWrite(f.env,'seed',f.io)).toThrow('no writes authorized')
  })
  test('the unmodified PG16 guard refuses PG17 enrollment regardless of a profile variable',async()=>{
    const {assertLocalDatabaseWrite}=await import('../db/safety');const f=fixture()
    expect(()=>assertLocalDatabaseWrite({...f.env,LOCAL_DATABASE_TEST_PROFILE:'pg17'},'seed',f.io)).toThrow('no writes authorized')
  })
  test('the PG17 SQL guard rejects a PG18 server',async()=>{
    const f=fixture(),target=assertPg17DatabaseWrite(f.env,'seed',f.io)
    await expect(verifyPg17Connection({unsafe:async()=>[{role:'vb_app',login:'vb_app',database:f.record.database,host:'::1',port:55432,version:180000,started:'1793680000'}]},target)).rejects.toThrow('no writes authorized')
  })
})
