// Preloaded only by the local browser harness. No production module imports this file.
import http from 'node:http'
import https from 'node:https'
import {syncBuiltinESMExports} from 'node:module'
const allowed=new Set(JSON.parse(process.env.MVP_ALLOWED_ORIGINS||'[]'))
for(const value of allowed){const u=new URL(value);if(u.protocol!=='http:'||u.hostname!=='127.0.0.1')throw Error('MVP_UNSAFE_WEB_ORIGIN')}
const approve=value=>{if(!allowed.has(new URL(value).origin))throw Error('MVP_WEB_EXTERNAL_HTTP_FORBIDDEN')}
const native=globalThis.fetch
globalThis.fetch=(input,init)=>{approve(input instanceof Request?input.url:String(input));return native(input,{...init,redirect:'error'})}
for(const [mod,protocol] of [[http,'http:'],[https,'https:']])for(const method of ['request','get']){
 const original=mod[method]
 mod[method]=function(...args){const v=args[0]
  const value=typeof v==='string'||v instanceof URL?String(v):`${v.protocol||protocol}//${v.hostname||v.host||'localhost'}:${v.port||(protocol==='https:'?443:80)}${v.path||'/'}`
  approve(value);return original.apply(this,args)
 }
}
syncBuiltinESMExports()
