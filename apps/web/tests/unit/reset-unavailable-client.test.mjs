import { test } from 'node:test'
import assert from 'node:assert/strict'
import { httpApi } from '../../src/api/http.js'

test('public reset request is not exposed by the web client while confirmation remains available', () => {
  assert.equal(Object.hasOwn(httpApi.auth, 'requestPasswordReset'), false)
  assert.equal(typeof httpApi.auth.confirmPasswordReset, 'function')
})
