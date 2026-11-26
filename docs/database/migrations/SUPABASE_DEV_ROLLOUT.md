# Supabase development rollout: plan (not executed)

**Status:** plan only, prepared by the DB team on 2026-11-24 at the owner's request and updated with the owner's decisions of
2026-11-25. Nothing in this document has been run.
**Base:** `main` at `7cbe7cc` (mail worker #93 and its follow-ups #95 merged), plus PR #97 (0014 and the `vb_mailer` limits) and
PR #98 (`apply-hosted.ts --to`) once merged.
**Target:** the Supabase development project pinned in `apps/api/db/hosted-migration-plan.ts` (us-east-1). Its plain project
reference stays in the operator's private review file. It is never written here, in Git, in chat or in a log.
**Reference for the staged migrations:** `docs/database/migrations/OPERATOR_STEPS_0008_0013.md`. This document adds the
hosted commands and checks around it.

**Every hosted step (H1–H9) needs the owner's written approval on the day.** The approval names the step and the commit or
digest. A step that shows anything other than its expected result stops the rollout until the owner has seen it.

## 0. Gate: all of these before H1

| # | Condition | Owner of the item | Check |
| --- | --- | --- | --- |
| G1 | ✅ PR #93 (mail worker) merged (`d1c618b`), follow-ups #95 merged | Backend + owner | done |
| G2 | PR #97 merged: 0014 (number fixed by the owner, 2026-11-25) and the `vb_mailer` limits in `roles.sql` | DB team + owner | `manifest.json` lists 0014; `roles.sql` has the `vb_mailer` lines |
| G3 | PR #98 merged: `apps/api/db/apply-hosted.ts` accepts `--to <id>` with the same rules as the local runners (stop early only, manifest, checksums and review digest unchanged), with offline tests | DB team (PR) + owner (merge) | `bun test ./test/hosted-executor.test.ts` |
| G4 | Sender subdomain verified in Resend (SPF, DKIM, DMARC) and a sending-only Resend key for staging | Owner | Resend dashboard shows the domain as verified |
| G5 | A secret store chosen for `vb_app`, `vb_mailer` and `vb_migrator` (§2.5 of the hosting plan, PR #92): the API host's store for `vb_app`, the worker's store for `vb_mailer`, the operator's password manager (or a CI environment with required reviewers) for `vb_migrator` | Owner | names of the stores, no values |
| G6 | The development ADMIN/TEMP trust policy is current: `docs/database/policies/dev-admin-temp-acceptance.json` expires **2026-12-06T13:47:30Z**. Renew before any hosted step after that | Owner | `status: APPROVED`, `expiresAt` in the future |
| G7 | Operator workstation: no production credentials; the repository at the approved `main` commit; PostgreSQL 17 `psql` client; the Supabase root CA file | DB team | `git rev-parse HEAD`, `psql --version` |
| G8 | A Super Admin person with an authenticator app, for operator step A | Owner | name only |

## 1. What I need from the owner

1. The written approvals per step (template in §4).
2. Items G2, G4, G5, G6 and G8 above.
3. The project's **database password for `postgres`** entered by the owner or the operator directly into `psql`'s prompt (never sent to anyone), or the owner runs H3 and H5 himself with the operator on a call.
4. Passwords for `vb_app`, `vb_mailer` and `vb_migrator`: generated and stored by the owner (or by the operator straight into the stores). They are typed into `psql`'s `\password` prompt only.

## 2. Steps

Conventions: `psql` runs from the operator workstation. `$PGURL_POSTGRES` is read from the password manager into the
environment of that one shell and unset afterwards; it is never echoed. Every `psql` call uses `-X -v ON_ERROR_STOP=1` and
TLS `sslmode=verify-full sslrootcert=<Supabase root CA>`. Checks print counts, names and booleans only.

### H1. Resume the project

- **Action (owner, dashboard):** resume (restore) the paused development project. Do not change its region or plan.
- **Checks (operator, read-only):**
  ```sql
  SELECT current_setting('server_version_num')::int >= 170000 AS pg17,   -- the hosted executor requires PostgreSQL 17
         current_database() = 'postgres' AS db,
         (SELECT count(*) FROM pg_namespace WHERE nspname = 'voxbazaar') AS voxbazaar_schema,      -- expected 0 (fresh)
         (SELECT count(*) FROM pg_roles WHERE rolname LIKE 'vb\_%') AS vb_roles;                    -- expected 0 (fresh)
  ```
  Expected: `pg17 = t`, `db = t`, `0`, `0`. If the schema or roles already exist, **stop**: roles.sql refuses existing
  names on purpose, and the state must be reviewed first.
- **Pooler check:** connect once as `postgres` through the Session pooler (port 5432) with `verify-full`. Transaction
  pooling (6543) is refused by the code and is not used.

### H2. Server logging (R2)

Supabase defaults: `log_statement = ddl`, `log_min_error_statement = error`
([Supabase docs](https://supabase.com/docs/guides/database/postgres/postgres-log-config)). With `ddl`, an
`ALTER ROLE … PASSWORD '…'` is written to the Postgres log; with `error`, a failing statement is logged with its text.
Settings (owner decision 2026-11-25):

```sql
-- as postgres; per role, so Supabase's own roles keep their defaults
ALTER ROLE vb_app    SET log_min_error_statement = 'panic';   -- after H3: failing API statements are not echoed to the log
ALTER ROLE vb_mailer SET log_min_error_statement = 'panic';
ALTER ROLE vb_migrator SET log_min_error_statement = 'panic';
```
- These run **after H3** (the roles must exist), in the same approved session as H4.
- If Supabase refuses `SET log_statement = 'none'` or one of the `ALTER ROLE … SET` lines, **continue** (owner decision
  2026-11-25): `\password` sends only a SCRAM verifier, never the password. Record in the evidence which statement was refused
  and the error class (no error text).
- Passwords are never typed as SQL text: H4 uses `\password`, which sends a SCRAM verifier, and the session first runs
  `SET log_statement = 'none';` so not even the verifier reaches the log.
- **Check:** `SELECT rolname, rolconfig FROM pg_roles WHERE rolname IN ('vb_app','vb_mailer','vb_migrator') ORDER BY 1;`
  shows the search_path and timeouts from roles.sql (for `vb_mailer`: statement 5 s, lock 3 s, idle-in-transaction 10 s, PR #97)
  and `log_min_error_statement=panic`.

### H3. Bootstrap roles and the schema (as `postgres`, a non-superuser with CREATEROLE)

```bash
psql -X -v ON_ERROR_STOP=1 "$PGURL_POSTGRES" -f apps/api/db/bootstrap/roles.sql
psql -X -v ON_ERROR_STOP=1 "$PGURL_POSTGRES" -f apps/api/db/bootstrap/extensions.sql   # verify-only on Supabase, see below
```
- `roles.sql` creates `vb_owner` (NOLOGIN), `vb_migrator`, `vb_app`, `vb_mailer` (LOGIN, no other attribute), the schema
  `voxbazaar` owned by `vb_owner`, the `vb_app`/`vb_migrator` timeouts, and records `postgres` as the bootstrap operator
  in `vb_mailer`'s role comment (needed by the 0009 precheck). It creates **no passwords**.
- `extensions.sql`: on Supabase pgcrypto already lives in `extensions`. Run the file's read-only check first; run its GRANT
  only if `has_schema_privilege('vb_owner','extensions','USAGE')` is false.
- **Checks:**
  ```sql
  SELECT rolname, rolcanlogin, rolinherit, rolsuper, rolcreaterole, rolcreatedb, rolbypassrls
    FROM pg_roles WHERE rolname IN ('vb_owner','vb_migrator','vb_app','vb_mailer') ORDER BY 1;
  SELECT shobj_description('vb_mailer'::regrole, 'pg_authid');                    -- 'voxbazaar bootstrap_operator=postgres'
  SELECT r.rolname AS role, m.rolname AS member, a.admin_option, a.inherit_option, a.set_option
    FROM pg_auth_members a JOIN pg_roles r ON r.oid = a.roleid JOIN pg_roles m ON m.oid = a.member
   WHERE r.rolname LIKE 'vb\_%' OR m.rolname LIKE 'vb\_%' ORDER BY 1, 2;
  SELECT has_schema_privilege('vb_owner','extensions','USAGE') AS owner_ext,
         (SELECT extnamespace::regnamespace::text FROM pg_extension WHERE extname = 'pgcrypto') AS pgcrypto_schema;
  ```
  Expected: the four roles exactly as created; the comment; memberships = `vb_owner → vb_migrator` (SET, no INHERIT, no
  ADMIN) plus the PostgreSQL 16+ **ADMIN-only** creator edges held by `postgres` (§4 of OPERATOR_STEPS); `owner_ext = t`,
  `pgcrypto_schema = extensions`. Anything else: stop.

### H4. Logins and secrets

In one `psql` session as `postgres`:
```
SET log_statement = 'none';
\password vb_migrator
\password vb_app
\password vb_mailer
```
- Each password: 32+ random characters from the password manager, typed or pasted into the prompt only, then stored at
  once in its store (G5). Never in chat, email, a ticket, a screenshot or Git.
- Then H2's `ALTER ROLE … SET` lines.
- **Pooler login check** for each custom role (R2 plan risk 1: custom roles through the Free-plan Session pooler were never
  proven): `psql` as `vb_app.<ref>`, `vb_mailer.<ref>` and `vb_migrator.<ref>` with `verify-full`, then
  `SELECT current_user, session_user;`. Expected: the role name twice. If the pooler refuses a custom role, **stop**; the
  fallback (a direct connection) is a paid add-on and needs an owner decision.
- `DATABASE_URL` (vb_app) goes into the API host's store; `MAIL_WORKER_DATABASE_URL` (vb_mailer) into the worker's;
  `MIGRATION_DATABASE_URL` (vb_migrator) into the operator's password manager only. None of them is set on another service.

### H5. Target review and digest (offline, then owner approval)

```bash
cd apps/api
bun db/migrate-hosted.ts --dry-run --target-review-file <private review JSON>      # prints the plan and reviewDigest
```
- The private review file (outside the repository) holds the dashboard metadata described in
  `docs/SUPABASE_HOSTED_COMPATIBILITY.md`; its project reference is checked against the committed SHA-256 pin.
- **The owner approves the printed `reviewDigest`.** It covers the target and the full migration manifest: any manifest
  change (for example adding 0014) produces a new digest and needs a new approval.

### H6. Apply 0001 → 0009

```bash
MIGRATION_DATABASE_URL=… bun db/apply-hosted.ts --apply --confirm-reviewed-migrations \
  --target-review-file <private review JSON> --review-digest <approved digest> --to 0009 \
  --evidence-file <private evidence path>
```
(`--to` exists only after D2, G3.) The executor verifies identity read-only, checks live privileges against the trust
policy, then applies in manifest order and stops after 0009.
- **Checks (as vb_app through the pooler, read-only):**
  ```sql
  SELECT count(*) AS applied, max(id) AS last FROM voxbazaar.schema_migrations;   -- 9, '0009'
  SELECT has_function_privilege('vb_mailer','voxbazaar.claim_outbox(integer)','EXECUTE') AS mailer_claim;   -- t
  ```

### H7. Operator step A: first Super Admin with a second factor

As in OPERATOR_STEPS §2A, as `vb_migrator` with `SET ROLE vb_owner`:
```sql
SELECT user_id, enrollment_token FROM voxbazaar.bootstrap_super_admin('<id>', '<email>', '<argon2id hash>', '<full name>');
```
- The Argon2id hash is made on the Super Admin's own machine (the API's hashing code, `Bun.password.hash(…, {algorithm:
  'argon2id'})`). The plaintext password never goes to SQL, chat or a log.
- **The API's enrollment routes can't be used yet:** the API on `main` calls `staff_mfa_confirm_v2`, which only 0013
  creates, and the API isn't pointed at the database before H9. So step A uses the operator procedure with the 0008
  functions, in a session the **Super Admin runs or watches**, because `staff_mfa_begin` returns the TOTP secret:
  ```sql
  SET ROLE vb_owner;
  SELECT secret_base32 FROM voxbazaar.staff_mfa_begin('<enrollment token>');   -- the Super Admin adds it to the app; nobody else keeps it
  SELECT voxbazaar.staff_mfa_confirm('<enrollment token>', '<6-digit code from the app>');   -- t
  ```
  Neither the token nor the secret is pasted into chat, a ticket or a log; the psql history of that session is cleared.
- **Check:**
  ```sql
  SELECT count(*) FROM voxbazaar.users u JOIN voxbazaar.staff_mfa m ON m.user_id = u.id AND m.confirmed_at IS NOT NULL
   WHERE u.staff_role = 'super_admin' AND u.status = 'active';                     -- 1
  ```

### H8. Operator step B: canary reset mail through the real worker

1. Worker configuration (worker's store): `MAIL_WORKER_DATABASE_URL` (vb_mailer), `RESEND_API_KEY` (staging, sending only),
   `MAIL_FROM` on the verified subdomain, `WEB_URL` = the staging web origin, `DATABASE_CONNECTION_MODE=session`,
   `DATABASE_SSL_CA_FILE`, `DATABASE_SCHEMA=voxbazaar`, `NODE_ENV=production`. **No** `MIGRATION_DATABASE_URL`.
2. Queue the canary as the operator: `SELECT voxbazaar.request_password_reset('<a mailbox the operator controls>');`
3. Run one batch: `bun --no-env-file src/jobs/mail-outbox-worker.ts --run --batch=1`. Expected log: `mail_outbox_batch`
   with `"sent":1`, exit 0. Logs carry no address or token (PR #93).
4. Confirm the mail arrived in the mailbox.
- **Check:**
  ```sql
  SELECT count(*) FROM voxbazaar.mail_outbox WHERE template = 'password_reset' AND sent_at > now() - interval '24 hours';  -- ≥ 1
  ```
- **0011 accepts for 24 hours from this send.** H9 must be approved and run inside that window, or step B is repeated.

### H9. Apply 0010 → 0013 (→ 0014)

```bash
MIGRATION_DATABASE_URL=… bun db/apply-hosted.ts --apply --confirm-reviewed-migrations \
  --target-review-file <private review JSON> --review-digest <approved digest> --evidence-file <private evidence path>
```
- **0010 signs everyone out once** (sessions of the old API). On a fresh project it has no effect.
- **Checks (read-only, counts only):**
  ```sql
  SELECT count(*), max(id) FROM voxbazaar.schema_migrations;                               -- 13 / '0013' (14 / '0014')
  SELECT count(*) FROM pg_namespace n JOIN pg_class c ON c.relnamespace = n.oid
   WHERE n.nspname = 'voxbazaar' AND c.relkind = 'r';                                        -- 27 tables
  SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'voxbazaar' AND has_function_privilege('public', p.oid, 'EXECUTE');    -- 0 (validation S18)
  SELECT count(*) FROM voxbazaar.audit_log
   WHERE actor ~ '[A-Za-z0-9._%+-]@[A-Za-z0-9][A-Za-z0-9-]*[.][A-Za-z0-9]'
      OR action ~ '[A-Za-z0-9._%+-]@[A-Za-z0-9][A-Za-z0-9-]*[.][A-Za-z0-9]';                  -- 0 with 0014 (no full address)
  SELECT has_table_privilege('vb_app','voxbazaar.refresh_tokens','SELECT') AS app_reads_tokens,          -- f
         has_column_privilege('vb_app','voxbazaar.users','role','INSERT') AS app_sets_role;              -- f
  ```
- Then the worker runs on its schedule (every minute, `--run`), and the API is pointed at `DATABASE_URL`.

## 3. After H9

- Scheduled jobs per PR #92 §3; the worker can log `voxbazaar.outbox_health()` (0014) for monitoring.
- Evidence (private store only): the executor evidence files, the check outputs above (counts and booleans), the dates
  and approval references. No URLs, hosts, references, passwords or addresses.
- Renew the ADMIN/TEMP policy before 2026-12-06 if hosted steps continue.

## 4. Approval template (one per step and day)

> Approved for <date>: Supabase development step H<n> (<name>) on main `<commit>` [review digest `<64 hex>`], run by
> <operator>. Stop and report on any unexpected result.

## 5. Order and timing

| Step | Needs before it | Can be on the same day |
| --- | --- | --- |
| H1 Resume | G1–G8 | H2–H5 |
| H3 Bootstrap, H4 logins, H2 logging | H1 | H5 |
| H5 Digest | H4 | owner approval of the digest |
| H6 0001–0009 | H5 approved, G3 | H7 |
| H7 Step A | H6, the Super Admin present | H8 |
| H8 Step B | H7, G4, worker configured | H9 within 24 h |
| H9 0010–0013/0014 | H8 within 24 h | — |
