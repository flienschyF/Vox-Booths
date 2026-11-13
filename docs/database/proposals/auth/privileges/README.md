# Database privilege baseline, allow-lists and staff-function verifier

| File | What it is |
| --- | --- |
| `collect.sql` | **Read-only collector.** Catalog SELECTs only: no data rows, no settings, no credentials. Prints one sorted line per fact for `vb_owner`, `vb_migrator`, `vb_app`, `vb_mailer` and `PUBLIC`: role attributes and memberships, database and schema privileges, owners, table, **column**, sequence and function privileges, SECURITY DEFINER and `search_path` of every function, default ACLs, RLS flags and triggers in schema `voxbazaar`. |
| `baseline-0007.txt` | today's state (0001–0007), as built by the local replica |
| `baseline-0008.txt` … `baseline-0011.txt` | the **reviewed allow-list** after each candidate migration |
| `diff-0007-to-0011.txt` | every privilege change of the whole plan in one place, for review |
| `verify-staff-functions.sql` | **Authorization verifier** (read-only). Every function `vb_app` can execute must satisfy all of these: no actor-id argument; every SECURITY DEFINER function on the reviewed list, with an exact `search_path`; each staff function takes `p_session_token` first and derives its actor from `staff_actor(p_session_token, '<permission>')` as its first statement; `staff_actor` is not executable by `vb_app` and re-checks session expiry, idle time, active staff status and a **confirmed** second factor. |

## How the tests use them (`../run-tests.sh`)

- **PV0007–PV0011:** after every forward step, and again after the rollbacks, the collector output must equal the allow-list of that stage line by line. Any extra grant, missing grant, changed owner or changed `search_path` fails the run.
- **SF0008–SF0011:** the verifier prints no violation at any stage.
- **SF-neg (negative control):** inside a rolled-back transaction the runner adds a SECURITY DEFINER function with a `p_actor_id` argument, granted to `vb_app`, and replaces `review_shop` with a body that skips `staff_actor`. The verifier must report both.
- Regenerate the allow-lists only on purpose: `VBX_WRITE_BASELINES=1 ./run-tests.sh`. Then review the `git diff` of these files like code.

## What the allow-list says for `vb_app` after 0011 (summary of `diff-0007-to-0011.txt`)

| Object | Removed | Added |
| --- | --- | --- |
| `users` | table INSERT; UPDATE of `password_hash`, `role`, `staff_role`, `status`, `shop_id` | INSERT of `id`, `email`, `password_hash`, `full_name`, `created_at` (plain buyer sign-up). UPDATE stays `full_name` only |
| `refresh_tokens` | SELECT, INSERT, UPDATE(`revoked_at`) | — (sessions only through functions) |
| `shops` | table INSERT; UPDATE of `status`, `status_reason`, `featured` | INSERT of the 8 columns the "Open Your Shop" route uses |
| `verifications` | table INSERT | INSERT(`shop_id`); a trigger refuses any status except `submitted` from `vb_app` |
| functions | — | EXECUTE on 19 SECURITY DEFINER functions (account, staff, session and, after 0011, reset). `PUBLIC` has EXECUTE on none |
| `vb_mailer` | — | USAGE on schema `voxbazaar`; EXECUTE on `claim_outbox`, `complete_outbox`, `fail_outbox`; nothing else |

## Running the collector on a hosted database

It is read-only and prints no secret. It does print object and role names, so treat the output as internal. Running it on Supabase still needs the owner's written approval, like the earlier logging review.

Expected differences on hosted:
- the `database …` lines, which depend on how the hosted database was created; on Supabase, `PUBLIC` keeps `TEMPORARY` (pending hosted TEMP approval);
- the `schema public` / `schema extensions` lines.

Every `voxbazaar` line must match the allow-list of the stage the database is at.
