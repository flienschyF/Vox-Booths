import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../src/routes/auth.ts', import.meta.url), 'utf8')

// Contract checks complement, but do not replace, the disposable PG17/HTTP MFA gate.
test('staff MFA is born bound to the exact newly issued login family', () => {
  expect(source).toContain('open_staff_session(${issued.session_id},${u.id},${String(ctx.body.totp)})')
  expect(source).not.toContain('bind_staff_login(')
  expect(source).not.toContain('open_staff_session(${u.id},')
})

test('missing or invalid staff MFA revokes the issued refresh token and denies login', () => {
  expect(source).toMatch(/if\(!ctx\.body\?\.totp\)\{await revokeRefresh\(result\.session_token\);fail\(401,'STAFF_MFA_REQUIRED'/)
  expect(source).toMatch(/if\(!s\?\.session_token\)\{await revokeRefresh\(result\.session_token\);fail\(401,'INVALID_MFA'/)
  expect(source).toContain('staffToken=s.session_token')
  expect(source).toContain('return sessionResponse(ctx,u,result.session_token,staffToken)')
})
