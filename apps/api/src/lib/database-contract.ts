import { contractError, redactedDatabaseError, type ContractErrors } from './database-errors'
import { ApiError, fail, invalid } from './http'

/**
 * Runs one SECURITY DEFINER contract call. Documented errors become their API errors. Anything else is logged with
 * redacted fields only and answered with a generic 500, so a raw database error never reaches the generic logger.
 */
export async function callContract<T>(event: string, errors: ContractErrors, run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error) {
    if (error instanceof ApiError) throw error
    const known = contractError(error, errors)
    // Server-side causes (missing grant, timeouts) are still worth a redacted log line.
    if (known && known.status >= 500) console.error(JSON.stringify({ event, ...redactedDatabaseError(error) }))
    if (known?.field) invalid([{ field: known.field, message: known.message }])
    if (known?.reason) fail(known.status, known.code, known.message, [{ field: known.detailField ?? '', message: known.message, reason: known.reason }])
    if (known) fail(known.status, known.code, known.message)
    console.error(JSON.stringify({ event, ...redactedDatabaseError(error) }))
    return fail(500, 'INTERNAL', 'Something went wrong on our side. Please try again.')
  }
}

export const STAFF_SESSION_ERRORS: ContractErrors = {
  '42501:VBX_STAFF_SESSION_INVALID': { status: 401, code: 'STAFF_REAUTH', message: 'Staff reauthentication is required.' },
  '42501:VBX_FORBIDDEN': { status: 403, code: 'FORBIDDEN', message: 'Your staff role cannot perform this action.' },
}
