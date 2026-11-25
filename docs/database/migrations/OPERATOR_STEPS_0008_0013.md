# Migrations 0008–0013: staged apply and operator steps

**Do not apply before the backend chain #64–#78 is merged.** 0010 revokes direct writes that the previous API still makes. The merge order is the migrations PR, then #64–#78, with no deployment and no hosted apply in between (owner decision 2026-11-22, option A).

## 1. Why the apply is staged

| Migration | Refuses until | Why |
| --- | --- | --- |
| 0008 | pgcrypto is installed in schema `extensions` and usable by `vb_owner` (`apps/api/db/bootstrap/extensions.sql`) | TOTP and token functions |
| 0009 | role `vb_mailer` exists with no attribute, no membership, and nobody can use it (see §4) | mail worker isolation |
| **0010** | **an active Super Admin has confirmed a second factor**, and every active staff account has one | prevents an admin lock-out when the direct writes are revoked |
| **0011** | **a password-reset mail was delivered by the mail worker in the last 24 hours** | proves the reset flow works before the old one is cut |

The runner therefore stops after 0009, the operator does steps A and B, and the runner continues:

```
bun db/migrate-pg17.ts --apply --confirm-reviewed-migrations --to 0009     # disposable PG17 (Windows tooling)
# operator steps A and B
bun db/migrate-pg17.ts --apply --confirm-reviewed-migrations               # 0010 -> 0013
```

`--to <id>` can only stop early. It never skips or reorders migrations. The manifest, checksum and history checks run unchanged against the full manifest. If the database is already past `<id>`, the runner refuses (tests: `apps/api/test/migration-stop-at.test.ts`).

## 2. Operator steps (between 0009 and 0010)

**A. First Super Admin and second factor**
1. Run as the migration operator (`vb_migrator` with `SET ROLE vb_owner`):
   - on an empty system: `SELECT user_id, enrollment_token FROM voxbazaar.bootstrap_super_admin(id, email, argon2id_hash, full_name)`. It refuses once any Super Admin exists. The Argon2id hash is made by the person's own client or by the API's hashing code; **the plaintext password never goes to SQL or to chat**;
   - otherwise, for an existing Super Admin: `SELECT voxbazaar.operator_issue_staff_enrollment(user_id, reason)`.
2. The Super Admin opens the enrollment link (the H2 routes from #75) or the operator relays the token privately. They then add the account to an authenticator app (`staff_mfa_begin`) and confirm a code (`staff_mfa_confirm_v2` once 0013 is applied; before that, `staff_mfa_confirm`).
3. Repeat for every other active staff account, or disable it first: 0010 refuses while any active staff account has no confirmed factor.

**B. Canary reset mail**
1. As the operator: `SELECT voxbazaar.request_password_reset('<a mailbox the operator controls>')`.
2. The mail worker (`vb_mailer`) claims the mail (`claim_outbox`), sends it through the mail provider, and acknowledges it (`complete_outbox`).
3. Confirm that the mail arrived. 0011 then accepts for 24 hours.

## 3. Where this is automated (disposable clusters only)

| Path | Implementation |
| --- | --- |
| Windows PG17 real-database tests (`postgres-isolated.integration.ts`, `mvp-fixture.ts`) | `apps/api/test/helpers/auth-operator-steps.ts`: synthetic `@example.test` Super Admin, random password, TOTP computed in-process, canary claimed and acknowledged by `vb_mailer` |
| Local replica and validation suite (WSL/Linux, Unix socket) | `docs/database/audit/tools/build-local-replica.sh` (runs `local-operator-steps.sh` before 0010). Load data that `vb_app` writes directly before 0010: `build-local-replica.sh 0007` → fixture → `build-local-replica.sh --continue` → `run-validation.sh` |
| Rollback 0013 → 0008 | `apps/api/test/helpers/rollback-0008-0013.ts` with the reviewed scripts in `docs/database/rollback/`. Each script refuses unless its migration is the latest applied |

## 4. PostgreSQL 16+ role behaviour (0009 precheck)

Since PostgreSQL 16, `CREATE ROLE` by a **non-superuser with CREATEROLE** gives the creator an **ADMIN OPTION** membership in the new role. The bootstrap superuser grants that edge, and the creator cannot remove it. On Supabase the creator is `postgres`. The edge lets the holder administer the role (for example set its password); it does not let them act as it (no INHERIT, no SET).

0009 therefore accepts exactly one kind of membership in `vb_mailer`: an **ADMIN-only edge held by the named migration operator**. `apps/api/db/bootstrap/roles.sql` records that name in `vb_mailer`'s role comment as `voxbazaar bootstrap_operator=<role>`. If the comment is absent, the default is `postgres`. A non-superuser cannot set a custom parameter on a role, but it can comment on a role it administers.

Refused:
- any other holder;
- any INHERIT or SET edge;
- any membership of `vb_mailer` in another role.

Validation probes:
- S15: the current state is clean;
- S16: a SET edge is refused;
- S17: an ADMIN-only edge of another role is refused.

The proofs create the roles through a non-superuser CREATEROLE operator, as on Supabase.

## 5. Supabase development: prerequisites before any hosted step

Each hosted step needs the owner's written approval.

1. **The backend chain #64–#78 is merged**, and the migrations PR before it, with no deployment in between.
2. **Staff enrollment path:** the H2 enrollment routes and UI (#75, which must call `staff_mfa_confirm_v2`), or the operator procedure in §2A with the token relayed privately.
3. **A working mail provider with a verified sender domain**, and the `vb_mailer` worker configured with its own credential in the secret store. Without it, step B (and therefore 0011) cannot pass.
4. **Bootstrap** as `postgres` (non-superuser): `roles.sql` (records `postgres` as the operator for 0009) and `extensions.sql`. On Supabase only verify the latter; pgcrypto already exists in `extensions`.
5. The R2 logging fixes and role timeouts, per the separate Supabase plan.
6. The development ADMIN/TEMP trust policy (`docs/database/policies/dev-admin-temp-acceptance.json`) **expires 2026-12-06**. Renew it before any hosted step after that date.
7. Apply with the hosted executor, staged the same way: `apply-hosted.ts … --to 0009`, steps A and B, then the same command without `--to`. `--to` follows the local runners' rules (stop early only; manifest, checksums and review digest unchanged; a history already past the stop point is refused), and the evidence records `historyThrough`, `stoppedAfter` and `pendingAfterStop` (tests: `apps/api/test/hosted-executor.test.ts`). Verify with counts only. `vb_app`'s `DATABASE_URL` goes into the secret store, never into chat, email or the repository.
