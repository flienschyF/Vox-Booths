// Access JWTs are bound to a database session family. No user-only or legacy JWT authorizes requests.
import { can, type Permission } from '@voxbazaar/shared'
import { env } from './env'
import { sql } from './db'
import { fail, type Ctx } from './http'
import { assertShopAccess, type ShopAccess } from './shop-policy'
const enc=new TextEncoder(),b64=(v:any)=>Buffer.from(v).toString('base64url')
let keyPromise:Promise<CryptoKey>|null=null
const key=()=>keyPromise??=crypto.subtle.importKey('raw',enc.encode(env.jwtSecret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify'])
export async function signAccess(userId:string,sessionId?:string){
 if(!sessionId)throw Error('SESSION_ID_REQUIRED')
 const now=Math.floor(Date.now()/1000),h=b64(JSON.stringify({alg:'HS256',typ:'JWT'})),b=b64(JSON.stringify({sub:userId,sid:sessionId,iat:now,exp:now+env.accessTtlSec}))
 return h+'.'+b+'.'+b64(await crypto.subtle.sign('HMAC',await key(),enc.encode(h+'.'+b)))
}
async function claims(token:string):Promise<{sub:string;sid:string}|null>{
 try{const parts=token.split('.');if(parts.length!==3)return null
 const[h,b,s]=parts,header=JSON.parse(Buffer.from(h,'base64url').toString()),body=JSON.parse(Buffer.from(b,'base64url').toString())
 if(header.alg!=='HS256'||header.typ!=='JWT'||typeof body.sub!=='string'||typeof body.sid!=='string'||!body.sid||!Number.isFinite(body.exp)||body.exp<=Date.now()/1000)return null
 if(!await crypto.subtle.verify('HMAC',await key(),Buffer.from(s,'base64url'),enc.encode(h+'.'+b)))return null
 return body
 }catch{return null}
}
export async function verifyAccess(token:string):Promise<string|null>{
 const c=await claims(token);if(!c)return null
 const[r]=await sql`select auth_session_active(${c.sub},${c.sid}) as active`
 return r?.active===true?c.sub:null
}
export const hashPassword=(p:string)=>Bun.password.hash(p,{algorithm:'argon2id'})
export const checkPassword=(p:string,h:string)=>Bun.password.verify(p,h).catch(()=>false)
export async function sessionIdentity(token:string){const[r]=await sql`select * from session_for_refresh(${token})`;if(!r)fail(401,'UNAUTHENTICATED','Session expired');return r as {user_id:string;session_id:string}}
export async function rotateRefresh(token:string){const[r]=await sql`select * from rotate_login_session(${token})`;return r?{userId:r.user_id as string,token:r.refresh_token as string}:null}
export async function revokeRefresh(token:string){await sql`select logout_session(${token})`}
export interface AuthUser{id:string;email:string;fullName:string;role:'buyer'|'seller'|'admin';staffRole:any;shopId:string|null;status:string}
export const publicUser=(r:any):AuthUser=>({id:r.id,email:r.email,fullName:r.full_name,role:r.role,staffRole:r.staff_role,shopId:r.shop_id,status:r.status})
const cache=new WeakMap<Ctx,Promise<AuthUser|null>>()
export function currentUser(ctx:Ctx):Promise<AuthUser|null>{
 if(!cache.has(ctx))cache.set(ctx,(async()=>{const a=ctx.req.headers.get('authorization')||'';if(!a.startsWith('Bearer '))return null
 const id=await verifyAccess(a.slice(7));if(!id)return null
 const[r]=await sql`select * from users where id = ${id}`;return r&&r.status==='active'?publicUser(r):null})())
 return cache.get(ctx)!
}
export async function requireUser(ctx:Ctx){const u=await currentUser(ctx);if(!u)fail(401,'UNAUTHENTICATED','Please sign in to continue.');return u!}
export async function currentSessionId(ctx:Ctx){await requireUser(ctx);return (await claims(ctx.req.headers.get('authorization')!.slice(7)))!.sid}
export async function requireSeller(ctx:Ctx,access:ShopAccess='read'){
 const u=await requireUser(ctx);if(u.role!=='seller'||!u.shopId)fail(403,'FORBIDDEN','This area is for sellers.')
 const[shop]=await sql`select * from shops where id = ${u.shopId}`;if(!shop)fail(404,'NOT_FOUND','Shop not found');assertShopAccess(shop.status,access);return{user:u,shop}
}
export async function requirePermission(ctx:Ctx,permission:Permission){const u=await requireUser(ctx);if(!can(u,permission))fail(403,'FORBIDDEN','You do not have permission for this action.');return u}
/** Refuse API startup before the reviewed auth schema and privilege cutover exist. */
export async function assertAuthSchema(){
 const[r]=await sql`select current_user as actor, to_regprocedure('voxbazaar.auth_session_active(text,text)') is not null as ready,
 has_column_privilege(current_user,'voxbazaar.users','role','UPDATE') as role_write,
 has_table_privilege(current_user,'voxbazaar.refresh_tokens','INSERT') as token_write`
 if(r?.actor!=='vb_app'||r.ready!==true||r.role_write||r.token_write)throw Error('AUTH_SCHEMA_NOT_READY')
}
