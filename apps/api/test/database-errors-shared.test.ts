import { describe, expect, test } from 'bun:test'
import { contractError, sharedDatabaseError, type ContractErrors } from '../src/lib/database-errors'

// Pure checks of the shared database-error mapping; no database, network or module mocks.
const dbError = (state: string, message: string) => Object.assign(new Error(message), { errno: state })
const ROW = dbError('22023', 'VBX_INVALID: account row rejected (users_password_hash_format)')
const ROUTE: ContractErrors = { '22023:VBX_INVALID': { status: 422, code: 'VALIDATION_ERROR', field: 'reason', message: 'Give a reason' } }

describe('sharedDatabaseError', () => {
  test.each(['57014', '55P03'])('%s is 503 SERVICE_UNAVAILABLE with a generic retry message', (state) => {
    expect(sharedDatabaseError(dbError(state, 'canceling statement due to timeout'))).toEqual({ status: 503, code: 'SERVICE_UNAVAILABLE', message: 'The service is busy right now. Please try again in a moment.' })
  })
  test('the 0013 account-row rule is a generic 422 that carries neither the rule nor the row', () => {
    const mapped = sharedDatabaseError(ROW)!
    expect(mapped).toEqual({ status: 422, code: 'VALIDATION_ERROR', message: 'Some account details could not be saved. Check them and try again.' })
    expect(JSON.stringify(mapped)).not.toMatch(/users_|account row rejected|argon2/)
  })
  test.each([
    ['another VBX_INVALID (route-specific input)', dbError('22023', 'VBX_INVALID: reason must be 5-500 characters')],
    ['22023 without a prefix', dbError('22023', 'invalid parameter value')],
    ['a constraint violation', dbError('23514', 'new row violates check constraint')],
    ['a non-database error', new Error('VBX_INVALID: account row rejected (x)')],
  ])('%s is not mapped here', (_label, error) => { expect(sharedDatabaseError(error)).toBeUndefined() })
})

describe('contractError precedence', () => {
  test("the account-row rule wins over a route's own 22023:VBX_INVALID field mapping", () => {
    expect(contractError(ROW, ROUTE)?.message).toBe('Some account details could not be saved. Check them and try again.')
  })
  test('for any other VBX_INVALID the route mapping wins', () => {
    expect(contractError(dbError('22023', 'VBX_INVALID: reason must be 5-500 characters'), ROUTE)).toEqual(ROUTE['22023:VBX_INVALID'])
  })
  test('timeouts map even when the route lists nothing for them; a missing grant stays 503 AUTH_UNAVAILABLE', () => {
    expect(contractError(dbError('57014', 'x'), ROUTE)?.code).toBe('SERVICE_UNAVAILABLE')
    expect(contractError(dbError('42501', 'permission denied for function x'), ROUTE)?.code).toBe('AUTH_UNAVAILABLE')
  })
})
