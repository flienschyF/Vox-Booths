// Pure validation: no environment-file reads, SQL clients, or provider connections.
export type SecurityEnvironment = Record<string, string | undefined>
export const isExplicitLocalMode = (mode: string | undefined) => mode?.trim() === 'development' || mode?.trim() === 'test'

export class RuntimeConfigurationError extends Error {
  constructor(readonly setting: 'JWT_SECRET', readonly reason: 'MISSING' | 'WEAK') {
    super('Unsafe JWT_SECRET configuration [' + reason + ']. Configure independent signing material outside local development.')
    this.name = 'RuntimeConfigurationError'
  }
}

/** Reject published defaults and obvious low-entropy patterns, without claiming to measure entropy. */
export function isObviousWeakSecret(value: string): boolean {
  const compact = value.toLowerCase().replace(/[^a-z0-9]/g, '')
  if (!compact || /devonly|changeme|replaceme|placeholder|example|password|postgres|secret|default|development|voxbazaar|synthetic|letmein/.test(compact)) return true
  if (/\s/.test(value) || new Set(value).size < 8) return true
  for (let width = 1; width <= Math.min(16, Math.floor(value.length / 2)); width++) {
    if (value === value.slice(0, width).repeat(Math.ceil(value.length / width)).slice(0, value.length)) return true
  }
  for (const alphabet of ['abcdefghijklmnopqrstuvwxyz', 'abcdefghijklmnopqrstuvwxyz0123456789', '0123456789', '0123456789abcdef', 'qwertyuiopasdfghjklzxcvbnm']) {
    const repeated = alphabet.repeat(Math.ceil(compact.length / alphabet.length) + 2)
    if (repeated.includes(compact) || [...repeated].reverse().join('').includes(compact)) return true
  }
  return false
}

export function validateRuntimeConfiguration(e: SecurityEnvironment) {
  const nodeEnv = e.NODE_ENV?.trim() || 'unset'
  const local = isExplicitLocalMode(nodeEnv)
  const jwtSecret = e.JWT_SECRET?.trim() || undefined
  if (!local) {
    if (!jwtSecret) throw new RuntimeConfigurationError('JWT_SECRET', 'MISSING')
    if (Buffer.byteLength(jwtSecret, 'utf8') < 32 || isObviousWeakSecret(jwtSecret)) {
      throw new RuntimeConfigurationError('JWT_SECRET', 'WEAK')
    }
  }
  return { nodeEnv, local, jwtSecret }
}

export function databaseCredentialProblem(url: URL, e: SecurityEnvironment): 'DATABASE_CREDENTIALS_UNSAFE' | 'DATABASE_ROLE_UNSAFE' | undefined {
  const local = isExplicitLocalMode(e.NODE_ENV)
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname.toLowerCase())
  if (local && loopback) return
  let password: string, username: string
  try { password = decodeURIComponent(url.password); username = decodeURIComponent(url.username).toLowerCase().split('.')[0]! }
  catch { return 'DATABASE_CREDENTIALS_UNSAFE' }
  if (Buffer.byteLength(password, 'utf8') < 16 || isObviousWeakSecret(password)) return 'DATABASE_CREDENTIALS_UNSAFE'
  if (!local && ['postgres', 'root', 'admin'].includes(username)) return 'DATABASE_ROLE_UNSAFE'
}
