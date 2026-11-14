import {test,expect} from 'bun:test'
import {isInvalidResetProof} from '../src/lib/database-errors'
test('both coordinated invalid-reset-proof formats retain their 400 classification',()=>{
 for(const message of ['VBX_INVALID_TOKEN','VBX_INVALID_TOKEN: reset link is invalid or expired'])for(const field of ['errno','code','sqlState','sqlstate'])expect(isInvalidResetProof({[field]:'42501',message})).toBe(true)
})
test('permissions, unavailable functions and unrelated errors never become invalid reset proofs',()=>{
 for(const error of [{errno:'42501',message:'permission denied for function complete_password_reset'},{errno:'42883',message:'function does not exist'},{errno:'42501',message:'VBX_INVALID_TOKEN_OTHER'},{errno:'P0001',message:'VBX_INVALID_TOKEN'},{message:'VBX_INVALID_TOKEN'},null,{}])expect(isInvalidResetProof(error)).toBe(false)
})
