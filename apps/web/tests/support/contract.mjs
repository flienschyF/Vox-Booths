// Shared access to the committed backend contract snapshot (tests/contract), for contract tests and e2e request checks.
import { readFileSync } from 'node:fs'

const read = (name) => JSON.parse(readFileSync(new URL(`../contract/${name}`, import.meta.url), 'utf8'))
export const backendRoutes = read('backend-routes.generated.json')
export const backendDtos = read('backend-dtos.json')

/** Missing response fields for a DTO kind, compared with the backend's mapper ([] when complete). */
export const missingFields = (kind, obj) => backendDtos.responses[kind].fields.filter((f) => !(obj && Object.hasOwn(obj, f)))

/** Problems with a request body, compared with what the backend route reads ([] when it conforms). */
export function requestProblems(kind, body) {
  const spec = backendDtos.requests[kind], problems = []
  for (const f of spec.required || []) if (!(body && Object.hasOwn(body, f))) problems.push(`missing ${f}`)
  for (const f of spec.forbidden || []) if (body && Object.hasOwn(body, f)) problems.push(`must not send ${f}`)
  if (spec.allowed) for (const f of Object.keys(body || {})) if (!spec.allowed.includes(f)) problems.push(`unexpected ${f}`)
  return problems
}
