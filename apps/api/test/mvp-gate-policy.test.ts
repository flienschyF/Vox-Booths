import {test,expect} from 'bun:test'
import {resolve} from 'node:path'
import {assertLocalApi,assertFreshCluster} from '../../../scripts/mvp-gate-policy.mjs'
test.each(['https://api.stripe.com','https://api.goshippo.com','https://project.supabase.co','http://example.com:4000','http://user:password@127.0.0.1:4000','http://127.0.0.1:4000/?target=hosted'])('gate rejects unsafe API target before I/O: %s',value=>{
  expect(()=>assertLocalApi(value)).toThrow()
})
test('gate permits only explicit numeric loopback HTTP with a port',()=>{
  expect(assertLocalApi('http://127.0.0.1:4100')).toBe('http://127.0.0.1:4100')
  expect(()=>assertLocalApi('http://127.0.0.1')).toThrow()
})
test('gate cannot adopt an existing or escaping cluster directory',()=>{
  const root=resolve('tmp/mvp-native-11111111-1111-4111-8111-111111111111')
  expect(()=>assertFreshCluster(root,resolve(root,'cluster'))).not.toThrow()
  expect(()=>assertFreshCluster(root,resolve(root,'../existing'))).toThrow()
  expect(()=>assertFreshCluster(resolve('tmp/existing'),resolve('tmp/existing/cluster'))).toThrow()
})
