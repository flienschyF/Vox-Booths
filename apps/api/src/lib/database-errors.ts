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
/**
 * Classifies by SQLSTATE plus prefix (`'42501:VBX_FORBIDDEN'`, or `'23505:'` for an unprefixed state). SQLSTATE 42501
 * without a prefix is PostgreSQL's own permission denial, i.e. a missing grant: 503, never a client error.
 */
export function contractError(error:unknown,errors:ContractErrors):ContractError|undefined {
 const state=databaseSqlState(error),code=databaseErrorCode(error)
 const known=errors[`${state}:${code??''}`]
 if(known)return known
 return state==='42501'&&!code?MISSING_GRANT:undefined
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
