/** Server-side GET to the API (see server-api.js). Never throws: a failed request gives { error: true }. */
export type ServerResult<T = any> = { data?: T; notFound?: boolean; error?: boolean }
export function serverGet<T = any>(path: string, revalidate?: number): Promise<ServerResult<T>>
