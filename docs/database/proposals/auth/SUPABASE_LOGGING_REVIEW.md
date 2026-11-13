# Supabase logging review (read-only)

Date: 2026-11-13 · Target: Supabase Development (us-east-1, PostgreSQL 17.11) · Approved by the owner as a strictly read-only configuration review.

## Method

**What was run:** one `SELECT` through the Supabase connector (Management API), reading:
- `pg_settings`, for logging, `auto_explain`, `pgaudit`, `pg_stat_statements` and activity-tracking settings;
- `pg_db_role_setting`, only keys starting with `log_`, `pgaudit.`, `auto_explain.`, `pg_stat_statements.`, `track_activit` or `debug_print`;
- `pg_extension`, for a few names.

**What was not done:** no setting, role, migration or data was changed. No credential value was read or is reproduced here, and the project reference is deliberately left out of this document.

**Why it matters.** The proposed 0008/0009 functions receive **raw credentials as parameters**:
- refresh tokens
- password-reset links
- staff session tokens
- TOTP codes

Today's API only sends SHA-256 hashes of tokens. Any place that logs statement **parameters** could therefore record a usable credential.

## Findings

| Setting | Value | Assessment |
| --- | --- | --- |
| `log_statement` | `ddl` | **OK.** Function calls (`SELECT voxbazaar.…`) are not logged. |
| `log_min_duration_statement` / `log_min_duration_sample` / `log_duration` | `-1` / `-1` / `off` | **OK.** No duration-based statement logging. |
| `log_min_error_statement` | `error` | **OK with condition R1.** The statement *text* of a failing call is logged (for example `VBX_INVALID_TOKEN`). With bind parameters the text only contains `$1`. |
| `log_parameter_max_length_on_error` | `0` | **OK.** Parameter values are not added to error logs. |
| `log_parameter_max_length` | `-1` (unlimited) | **Latent risk (L1).** It is harmless today because no statements are logged. If anyone later enables duration or statement logging, full parameter values (raw tokens) would be logged. |
| `auto_explain.log_min_duration` | `10000` ms (set by the platform) | **Latent risk (L2).** A statement running 10 s or longer is logged with its plan and query text… |
| `auto_explain.log_parameter_max_length` | `-1` (unlimited) | …**including bind parameter values.** An auth function blocked for 10 s or more (for example waiting on a lock) would log the raw token. |
| `auto_explain.log_nested_statements` | `off` | OK (statements inside the functions are not logged separately). |
| `pgaudit.log` / `pgaudit.log_parameter` / `pgaudit.role` | `none` / `off` / empty | **OK.** No session or object audit logging, and no parameter logging. |
| `pg_stat_statements.track` | `top` (extension installed) | **OK with R1.** Stores normalised query text (`$1`), never bind values. |
| `track_activities` / `track_activity_query_size` | `on` / `1024` | **OK with R1.** `pg_stat_activity` shows `$1`, not values, while a call runs. |
| `debug_print_*` | `off` | OK. |
| Role or database overrides | `log_statement=none` for `supabase_admin`, `supabase_auth_admin`, `supabase_storage_admin` only | **OK.** No override for any `vb_*` role. |
| `log_destination` / `logging_collector` | `csvlog` / `on` | Logs go to the platform's log pipeline (Log Explorer). |
| pgcrypto | 1.3 in schema `extensions` | Prerequisite of 0008 is present. Whether `vb_owner` may use it is still to be confirmed. |

## Not visible through SQL (to check in the dashboard, read-only, by the owner)

- Log Explorer retention and who can read the logs.
- Supavisor (pooler) and Management API logs: they are expected to log connections and API calls, not SQL parameters. Unverified.
- Platform defaults that may change during Supabase upgrades.

## Requirements for the design (no hosted change)

| Id | Requirement | Where |
| --- | --- | --- |
| **R1** | The API calls every auth function with **bound parameters only** (Bun `sql` tagged templates). Never interpolate a token or code into SQL text, and never use `sql.unsafe` for them. | `BACKEND_COORDINATION.md` §3; API PR checklist |
| **R2** | The API runs auth calls with `statement_timeout` and `lock_timeout` well below 10 s (proposal: 3 s), so they can never reach the `auto_explain` threshold (L2). The functions themselves take well under 1 ms (validation: under 0.1 ms measured locally). | API PR |
| **R3** | The API never logs request bodies, cookies or `Authorization` headers on auth routes, and the mail worker never logs `payload`. | API PR, `MAIL_WORKER_RUNBOOK.md` |

## Recommendations (configuration changes: each needs owner approval, none made)

1. Set `auto_explain.log_parameter_max_length = 0` (closes L2 at the source). On Supabase this may need a support request or the custom-config CLI.
2. Set `log_parameter_max_length = 0` (closes L1 before anyone enables duration logging).
3. Re-run this read-only review before any hosted migration and after Supabase platform upgrades.

## Conclusion

With R1–R3 in the API, the current configuration does not log credential values passed to the proposed functions. Two latent risks (L1, L2) remain in platform defaults. They are tracked in [RISK_REGISTER.md](RISK_REGISTER.md) and covered by R1 and R2 until a configuration change is approved.
