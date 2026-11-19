import {resolve,relative} from 'node:path'
export const REVIEWED_M3='31b316d526f01654b16798fdeff7137b5082e87b'
export function assertLocalApi(value){
  const u=new URL(value)
  if(u.protocol!=='http:'||u.hostname!=='127.0.0.1'||!u.port||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('MVP_GATE_UNSAFE_API')
  return u.origin
}
export function assertFreshCluster(root,data){
  const rel=relative(resolve(root),resolve(data))
  if(rel!=='cluster'||!/^mvp-native-[a-f0-9-]{36}$/.test(resolve(root).split(/[\\/]/).at(-1)))throw Error('MVP_GATE_UNSAFE_CLUSTER')
}
