// Where to go after signing in. Only paths on this site: '//host' and '/\host' would send the user to another site.
export const safeNextPath = (params) => { const n = params?.get('next'); return n && /^\/(?![\/\\])/.test(n) && !/[\u0000-\u001f]/.test(n) ? n : null }
