# Supabase development rollout: evidence summary (H1–H9)

**What this is:** the record of the development rollout run on 2026-11-25/26 under
[`migrations/SUPABASE_DEV_ROLLOUT.md`](migrations/SUPABASE_DEV_ROLLOUT.md). Counts, booleans, step names, commits and digests
only. No project reference, host, password, key, hash or address appears here; the full outputs stay in the operator's
private evidence store (one file per step, project reference and host masked).

**Target:** the development project pinned in `apps/api/db/hosted-migration-plan.ts` (us-east-1). Identity confirmed by
the operator against the pin (SHA-256 of the reference) before H1, and by the executor in H6 and H9 (`projectRefSha256`
in its evidence equals the pin).
**Code:** `main` at `0d7d2e9323093bb1ef6575894173d8aff5676154` (tree `bed07cba86e89b0c9b314860a36a3093ad1c75ea`), CI green
(run 45606238588), migration 0014 SHA-256 `555aa38f250d3f24dd83c464d8b19df26e9d059962cff812ae1fc2bfd410dce0`.
**Review digest:** `6b7790dff6b63f1787398805e72aff590b376329937fd29854752b3a4d5b0276` (14 migrations, 0001–0014),
recomputed independently from the same commit with the same result.
**Operator:** DB team, with the owner on the call. Every hosted step had the owner's written approval naming the step and the
commit or digest. Times are UTC.

## Result

| Final check (read only, as `postgres`, 2026-11-25 16:06) | Result |
| --- | --- |
| `schema_migrations` | 14 rows, last `0014`, history matches the manifest |
| Tables in `voxbazaar` | 27 |
| `voxbazaar` functions executable by PUBLIC | 0 |
| `audit_log` rows with a full e-mail address | 0 (0014) |
| `vb_app` can read `refresh_tokens` / insert `users.role` | false / false |
| `vb_migrator` can log in | false (`NOLOGIN` after H9, owner decision) |
| Active Super Admins with a confirmed second factor | 1 |
| `anon`, `authenticated`, `service_role` with USAGE on `voxbazaar` | 0 |
| Data API | disabled for the whole project (unchanged) |
| RLS | not enabled (owner decision; access is by role grants) |

## Steps

| Step | When | What happened | Result |
| --- | --- | --- | --- |
| H1 resume | 12:51 | Project resumed by the operator (owner's instruction); region and plan unchanged | healthy |
| H1 checks | 13:15 | PG17, `postgres` login, TLS `verify-full` fine; **unexpected:** schema `voxbazaar` and 3 `vb_` roles already existed | stopped, reported |
| h1-inspect | 13:25 | Read only, rolled back. Leftover early-November rehearsal: roles `vb_owner`, `vb_app`, `vb_migrator` (old limits, no `vb_mailer`, passwords set by an unknown holder); schema with 20 tables, 7 functions, history 0001–0007 matching the manifest; no grants to `anon`/`authenticated`/`service_role`; no `vb_` sessions | reported |
| h1-cleanup | 13:38 | Owner-approved script (SHA-256 `68f9154ca591ac38c9f431f7f9d8fb67be9ca06b61f81e2f1144b494beded6da`), one transaction as `postgres`. Guards passed (3 roles, 20 tables, history 0001–0007, every data table empty, no sessions). Dropped the schema (27 objects) and the 3 roles | 0 / 0, committed |
| H1 re-run | 13:40 | Fresh state | schema 0, `vb_` roles 0 |
| H3 | 13:41 | `roles.sql` from the approved commit; `GRANT USAGE ON SCHEMA extensions TO vb_owner` was needed and applied | 4 roles, attributes, limits, comment and memberships as specified |
| H2 / H4 | 13:48 | `SET log_statement = 'none'` accepted; 3 passwords set with `\password`; `log_min_error_statement = panic` accepted on all three roles | all accepted (SQLSTATE 00000) |
| H4 logins | 13:52 | `vb_app`, `vb_mailer`, `vb_migrator` through the Session pooler, `verify-full` | 3 / 3 (`current_user = session_user`) |
| H5 | 13:54 | Offline review digest printed and sent to the owner | approved |
| H6 | 14:03 | `apply-hosted.ts --to 0009` with the approved digest | `APPLIED` 0001–0009, stopped after 0009, server 170011 |
| H6 check | 14:07 | As `vb_app`, read only | 9 migrations, `vb_mailer` may execute `claim_outbox`, `vb_app` cannot write history |
| Rotation | 14:20–14:55 | `vb_migrator` password exposed (see incidents) and rotated with owner approval; stored SCRAM verifier confirmed equal to the password-manager value; pooler accepted the new password after its cache refreshed | login ok |
| Pre-H7 | 14:49 | Read only: no `vb_migrator` session, history 0001–0009 matches main, roles and memberships unchanged since H3/H4 | as expected |
| H7 | 15:11–15:17 | Operator step A with the owner watching: `bootstrap_super_admin`, `staff_mfa_begin`, `staff_mfa_confirm` with the owner's authenticator; setup key shown on screen only, then cleared | 1 Super Admin with a confirmed second factor |
| H8 | 15:30–15:59 | Canary: one reset mail queued for the Super Admin's own mailbox, sent by the real worker (`vb_mailer`, Resend sandbox sender) | delivered (provider 200), confirmed in the inbox and in the provider log; outbox pending 0 |
| H9 | 16:02 | `apply-hosted.ts` (no `--to`) with the same digest | `APPLIED` 0010–0014, history through 0014 |
| NOLOGIN | 16:05 | `ALTER ROLE vb_migrator NOLOGIN` as `postgres` | `vb_migrator` cannot log in |
| H9 checks | 16:06 | See "Result" | all as expected |

## Incidents and decisions

1. **Leftover rehearsal (H1).** The project was not fresh. Inspected read only, then removed with a guarded, owner-approved
   script, then H1 re-run. The roles' old passwords were never recovered or used.
2. **`vb_migrator` password exposed (after H6).** Pasted into a chat by mistake. Shell history cleared, password rotated
   with approval (as `postgres`, `log_statement` off, `\password`), verified without login attempts, then logged in once the
   pooler cache refreshed. The exposed value is no longer valid.
3. **Super Admin password hash exposed before H7.** Pasted into an operator chat by mistake before the account existed. Owner
   decided to continue with that hash. Recommendation stays on record: give the Super Admin a unique password for VoxBazaar and
   replace the hash through the normal password-change flow.
4. **Resend keys.** A key was shared in a messenger; owner's decision. The first two H8 sends used the key of a different
   Resend account and were refused (403, not counted as failed attempts); the owner replaced the key in the password manager,
   the third send was delivered. Recommendation: revoke the key that was shared in the messenger.
5. **H2 fallback not needed.** Supabase accepted both the session `log_statement` change and the role-level
   `log_min_error_statement` settings.

## Still open

- Point the API at the database (`dev:supabase`, PR #100) and confirm with read-only counts that new accounts and categories
  land there.
- Schedule the mail worker (every minute, `vb_mailer`), and add `outbox_health()` to monitoring.
- Backups: the Free plan shows none. Plan in a separate document.
- Renew the ADMIN/TEMP trust policy (`policies/dev-admin-temp-acceptance.json`) before **2026-12-06T13:47:30Z**.
- `vb_migrator` stays `NOLOGIN` until the next approved rollout.
