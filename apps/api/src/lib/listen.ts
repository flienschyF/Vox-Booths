// Where the API listens (B1). Pure except for startApi, which takes the serve function so tests can replace it.
//
// Local development and tests (NODE_ENV=development|test): loopback only. API_HOST unset = 127.0.0.1 and ::1 (so both
// forms of "localhost" work); API_HOST may name one loopback address. Anything else is refused, so a development API with
// its fallback JWT secret is never reachable from the local network.
// Deployed (any other NODE_ENV): API_HOST is required and used as given (for example 0.0.0.0 in a container behind the
// host's edge). There is no silent default, so binding to every interface is always an explicit choice.
import { isLocalEnvironment } from './database-config'

const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost'])
const HOST = /^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*|[0-9.]{7,15}|[0-9A-Fa-f:.]{2,45})$/

export interface ListenPlan { hosts: string[]; implicit: boolean }

export function listenPlan(e: Record<string, string | undefined>): ListenPlan {
  const raw = (e.API_HOST ?? '').trim().replace(/^\[(.*)\]$/, '$1')
  if (isLocalEnvironment(e.NODE_ENV)) {
    if (!raw) return { hosts: ['127.0.0.1', '::1'], implicit: true }
    if (!LOOPBACK.has(raw.toLowerCase())) throw new Error('Unsafe API configuration: API_HOST must be 127.0.0.1, ::1 or localhost in local development')
    return { hosts: [raw.toLowerCase()], implicit: false }
  }
  if (!raw) throw new Error('Unsafe API configuration: API_HOST is required outside local development (for example 0.0.0.0 in a container)')
  if (!HOST.test(raw)) throw new Error('Unsafe API configuration: API_HOST must be a hostname or IP address')
  return { hosts: [raw], implicit: false }
}

type Serve = (options: any) => { url: URL; stop: (force?: boolean) => void }

/**
 * Starts one listener per host on the same port. With the implicit local default, a machine without IPv6 loopback
 * still starts on 127.0.0.1 (the ::1 listener is skipped and logged); an explicitly configured host must bind.
 */
export function startApi(plan: ListenPlan, options: Record<string, unknown>, serve: Serve = Bun.serve as unknown as Serve,
  log: (line: Record<string, unknown>) => void = (l) => console.log(JSON.stringify(l))) {
  const servers: ReturnType<Serve>[] = []
  for (const [i, hostname] of plan.hosts.entries()) {
    try { servers.push(serve({ ...options, hostname })) }
    catch (e) {
      if (plan.implicit && i > 0) { log({ event: 'api_listen_skipped', hostname }); continue }
      for (const s of servers) s.stop(true)
      throw e
    }
  }
  return servers
}
