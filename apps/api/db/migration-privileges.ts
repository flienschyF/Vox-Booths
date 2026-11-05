/**
 * Pure assessment only: caller-supplied facts are NOT verified database identity.
 * Hosted results can never authorize execution. No environment variable selects a policy.
 */
export type MigrationPrivilegePolicy = 'local-disposable' | 'supabase-hosted-review'
export interface MigrationPrivilegeFacts {
  migrator_owner: boolean
  app_owner: boolean
  app_migrator: boolean
  app_memberships: boolean
  app_ddl: boolean
  app_other_ddl: boolean
  app_db_ddl: boolean
  app_temp: boolean
  public_temp?: boolean
}
export function assessMigrationPrivileges(facts: MigrationPrivilegeFacts | undefined, policy: MigrationPrivilegePolicy) {
  const violations: string[] = []
  if (policy !== 'local-disposable' && policy !== 'supabase-hosted-review') throw new Error('Unknown migration privilege policy')
  if (facts?.migrator_owner !== true) violations.push('migrator-owner-membership')
  for (const key of ['app_owner','app_migrator','app_memberships','app_ddl','app_other_ddl','app_db_ddl'] as const)
    if (facts?.[key] !== false) violations.push(key)
  if (policy === 'local-disposable') {
    if (facts?.app_temp !== false) violations.push('runtime-temp')
  } else {
    // Hosted TEMP is a provider compatibility exception proposed for separate approval.
    // Require explicit catalog evidence of its PUBLIC source; NOINHERIT does not remove it.
    if (typeof facts?.app_temp !== 'boolean' || typeof facts?.public_temp !== 'boolean' ||
        (facts.public_temp && !facts.app_temp) || (facts.app_temp && !facts.public_temp))
      violations.push('unverified-hosted-temp-source')
  }
  return {
    policy, violations,
    localPrivilegeChecksPassed: policy === 'local-disposable' && violations.length === 0,
    executionAuthorized: false as const,
    pending: policy === 'supabase-hosted-review'
      ? ['verified-project-identity','live-role-and-object-acls','explicit-temp-risk-approval','explicit-admin-policy-approval','reviewed-hosted-executor']
      : [],
  }
}
