/** Bun exposes SQLSTATE as errno; adapters may use code/sqlState. Never classify by message alone. */
export function databaseSqlState(error:unknown):string|undefined {
 if(!error||typeof error!=='object')return undefined
 for(const field of ['errno','code','sqlState','sqlstate']){const value=(error as Record<string,unknown>)[field];if(typeof value==='string'&&/^[0-9A-Z]{5}$/.test(value))return value}
 return undefined
}
/** The documented `VBX_*` prefix of a database-function error, if present. */
export function databaseErrorCode(error:unknown):string|undefined {
 const message=(error as any)?.message
 return typeof message==='string'?/^VBX_[A-Z_]+/.exec(message)?.[0]:undefined
}
/** `field` = a 422 field error. `reason` (+ `detailField`) = a machine-readable cause sent in `details` with any status. */
export interface ContractError{status:number;code:string;message:string;field?:string;reason?:string;detailField?:string}
export type ContractErrors=Record<string,ContractError>
const MISSING_GRANT:ContractError={status:503,code:'AUTH_UNAVAILABLE',message:'This action is temporarily unavailable. Please try again.'}
const BUSY:ContractError={status:503,code:'SERVICE_UNAVAILABLE',message:'The service is busy right now. Please try again in a moment.'}
const ACCOUNT_ROW_REJECTED:ContractError={status:422,code:'VALIDATION_ERROR',message:'Some account details could not be saved. Check them and try again.'}
/**
 * Database errors every route maps the same way: statement_timeout (57014) and lock_timeout (55P03) are a busy service,
 * and 0013's account-row rule (users_validate_row, 22023 VBX_INVALID) is a validation error. The response is generic and
 * never carries the rule text or the row. The account-row rule wins over a route's own 22023:VBX_INVALID mapping (which is
 * for invalid input such as a reason); for every other error the route's mapping wins.
 */
export function sharedDatabaseError(error:unknown):ContractError|undefined {
 const state=databaseSqlState(error)
 if(state==='57014'||state==='55P03')return BUSY
 if(isAccountRowRejected(error))return ACCOUNT_ROW_REJECTED
 return undefined
}
/** 0013 users_validate_row: SQLSTATE 22023 with its fixed 'VBX_INVALID: account row rejected' prefix (the rule follows). */
function isAccountRowRejected(error:unknown):boolean {
 const message=(error as any)?.message
 return databaseSqlState(error)==='22023'&&typeof message==='string'&&message.startsWith('VBX_INVALID: account row rejected')
}
/**
 * Classifies by SQLSTATE plus prefix (`'42501:VBX_FORBIDDEN'`, or `'23505:'` for an unprefixed state). SQLSTATE 42501
 * without a prefix is PostgreSQL's own permission denial, i.e. a missing grant: 503, never a client error.
 */
export function contractError(error:unknown,errors:ContractErrors):ContractError|undefined {
 const state=databaseSqlState(error),code=databaseErrorCode(error)
 if(isAccountRowRejected(error))return ACCOUNT_ROW_REJECTED
 const known=errors[`${state}:${code??''}`]
 if(known)return known
 return sharedDatabaseError(error)??(state==='42501'&&!code?MISSING_GRANT:undefined)
}
/** Log fields that are safe to keep: a failing-row DETAIL can contain password hashes or INFORM address data. */
export function redactedDatabaseError(error:unknown){
 const constraint=(error as any)?.constraint??(error as any)?.constraint_name
 return{sqlState:databaseSqlState(error)||'unknown',code:databaseErrorCode(error)||null,constraint:typeof constraint==='string'?constraint:null}
}
/** Only the documented reset-proof error is a client error; deployment permission failures stay unavailable. */
export function isInvalidResetProof(error:unknown):boolean {
 return databaseSqlState(error)==='42501'&&typeof(error as any)?.message==='string'&&/^VBX_INVALID_TOKEN(?::|$)/.test((error as any).message)
}
