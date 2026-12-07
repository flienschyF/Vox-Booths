/** Server-side GET to the API (see server-api.js). Never throws: a failed request gives { error: true }. */
export function serverGet(path: string, revalidate?: number): Promise<{ data?: any; notFound?: boolean; error?: boolean }>
