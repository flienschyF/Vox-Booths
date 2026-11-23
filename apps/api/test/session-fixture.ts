// Explicit disposable runner only. Extends the real 0001-0007 fixture with pinned UNAPPLIED proposals, never hosted.
import {SQL} from 'bun'
import {readFileSync,writeFileSync,realpathSync} from 'node:fs'
import {createHash} from 'node:crypto'
const c=JSON.parse(readFileSync(process.argv[2],'utf8')),u=new URL(c.adminUrl)
if(u.hostname!=='127.0.0.1'||u.username!=='mvp_fixture_admin'||!c.data.includes('mvp-native-'))throw Error('UNSAFE_AUTH_FIXTURE')
const db=new SQL(c.adminUrl,{max:1,connection:{search_path:'pg_catalog,voxbazaar,pg_temp'}})
try{
 const[i]=await db`select current_user,current_setting('data_directory') as directory,inet_server_port() as port`
 if(i.current_user!=='mvp_fixture_admin'||realpathSync(i.directory)!==realpathSync(c.data)||Number(i.port)!==c.pgPort)throw Error('FIXTURE_IDENTITY')
 const accounts=JSON.parse(readFileSync(c.accountsFile,'utf8'))
 for(const account of Object.values(accounts) as any[])await db`update users set password_hash=${await Bun.password.hash(account.password,{algorithm:'argon2id'})} where id=${account.id}`
 await db.unsafe('CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto WITH SCHEMA extensions; GRANT USAGE ON SCHEMA extensions TO vb_owner; GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA extensions TO vb_owner; CREATE ROLE vb_mailer LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS')
 const pinned=JSON.parse(readFileSync(new URL('./fixtures/pr62-auth.json',import.meta.url),'utf8'))
 const apply=async(part:string)=>{const f=pinned.files.find((x:any)=>x.path.includes('/'+part+'_'));if(!f||createHash('sha256').update(f.sql).digest('hex')!==f.sha256)throw Error('PINNED_PROPOSAL_HASH');await db.begin(async tx=>{await tx.unsafe('SET LOCAL ROLE vb_owner');await tx.unsafe(f.sql)})}
 await apply('0008');await apply('0009')
 for(const a of Object.values(accounts) as any[]){
  const[user]=await db`select role from users where id=${a.id}`
  if(user.role==='admin')await db`insert into staff_mfa(user_id,secret,secret_issued_at,confirmed_at) values(${a.id},extensions.gen_random_bytes(20),clock_timestamp(),clock_timestamp())`
 }
 await db.begin(async tx=>{await tx.unsafe('SET LOCAL ROLE vb_owner');await tx.unsafe(readFileSync(new URL('../../../docs/database/proposals/session-revocation/SESSION_REVOCATION.sql.draft.txt',import.meta.url),'utf8'))})
 await apply('0010')
 await db.unsafe('CREATE ROLE mvp_auth_observer LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS; ALTER ROLE mvp_auth_observer SET default_transaction_read_only=on; GRANT USAGE ON SCHEMA voxbazaar TO mvp_auth_observer; GRANT SELECT ON voxbazaar.refresh_tokens,voxbazaar.login_sessions TO mvp_auth_observer')
 for(const a of Object.values(accounts) as any[]){const [m]=await db`select encode(secret,'hex') as secret from staff_mfa where user_id=${a.id}`;if(m)a.testTotpSecret=m.secret}writeFileSync(c.accountsFile,JSON.stringify(accounts))
 console.log(JSON.stringify({status:'PASS',schema:'real 0001-0007 + pinned PR62 d3a676b4 0008/0009 + unnumbered amendment + 0010, private test only',role:'vb_app',passwords:'synthetic Argon2id verified in API only',hosted:false}))
}finally{await db.close()}