/** Bun exposes SQLSTATE as errno; adapters may use code/sqlState. Never classify by message alone. */
export function databaseSqlState(error:unknown):string|undefined {
 if(!error||typeof error!=='object')return undefined
 for(const field of ['errno','code','sqlState','sqlstate']){const value=(error as Record<string,unknown>)[field];if(typeof value==='string'&&/^[0-9A-Z]{5}$/.test(value))return value}
 return undefined
}
/** Only the documented reset-proof error is a client error; deployment permission failures stay unavailable. */
export function isInvalidResetProof(error:unknown):boolean {
 return databaseSqlState(error)==='42501'&&typeof(error as any)?.message==='string'&&/^VBX_INVALID_TOKEN(?::|$)/.test((error as any).message)
}
