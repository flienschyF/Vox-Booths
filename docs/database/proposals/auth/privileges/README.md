# Database privilege baseline, allow-lists and staff-function verifier (revision 6)

| File | What it is |
| --- | --- |
| `collect.sql` | **Read-only collector.** Catalog SELECTs only: no data rows, no setting values except the `vb_*` roles' own settings, no credentials. Prints one sorted line per fact:<br>• role attributes, memberships and settings of the `vb_*` roles<br>• database and schema privileges<br>• owners<br>• table, **column**, sequence, function, type, foreign-server and wrapper privileges, for **every grantee**, with **grantor** and **WITH GRANT OPTION**<br>• SECURITY DEFINER, `search_path` and an **md5 of the source** of every function<br>• triggers with their **enabled** state<br>• RLS flags and **policies**<br>• default ACLs<br>• **parameter ACLs** (`GRANT SET ON PARAMETER`)<br>• **publications**, event triggers and large objects<br>An owner's own implicit privileges are not printed: ownership is printed instead, and PG17's extra `MAINTAIN` would otherwise differ from PG16. |
| `baseline-0007.txt` … `baseline-0011.txt` | the **reviewed allow-list** after each stage |
| `diff-0007-to-0011.txt` | every privilege change of the whole plan in one place, for review |
| `verify-staff-functions.sql` | **Authorization verifier** (read-only). For every function `vb_app` can execute, it checks:<br>• no actor-id argument<br>• every SECURITY DEFINER function is on the reviewed list **by full signature**, with an exact `search_path`<br>• each staff function takes `p_session_token` first, and its first statement is `staff_actor(p_session_token, '<its listed permission>')`<br>• no function call in a staff function's `DECLARE` (except `require_reason`), and no `EXCEPTION` handler<br>• `staff_actor` is not executable by `vb_app`<br>It also prints a **source pin** (md5) for each reviewed function and for `staff_actor`. |
| `reviewed-functions-0008.txt` … `-0011.txt` | the reviewed pins per stage. Any change to a function body fails SF until it is reviewed again and the pin is updated. This is the answer to review finding F3: text rules alone can be satisfied by a body that ignores them. |
| `verifier-negative-control.sql` | rolled back. It adds the five tricks from finding F3 (forged actor id, a check only in a comment, a swallowing EXCEPTION handler, a DECLARE side effect, an unreviewed overload); each must be reported |
| `collector-negative-control.sql` | rolled back. It applies nine changes the revision 5 collector missed (finding F2); each must appear in the diff |

## How the tests use them (`../run-tests.sh`)

- **PV0007–PV0011:** after every forward step, and again after the rollbacks, the collector output must equal the allow-list of that stage line by line.
- **PV-neg:** the collector negative control.
- **SF0008–SF0011:** no violation, and the pins equal `reviewed-functions-<stage>.txt`.
- **SF-neg:** the verifier negative control.
- Regenerate allow-lists and pins only on purpose (`VBX_WRITE_BASELINES=1 ./run-tests.sh`), then review the `git diff` of these files like code.

## What the allow-list says for `vb_app` after 0011

See [`../CONTRACTS.md`](../CONTRACTS.md) §4 for the summary. In short:
- `users`: only plain buyer sign-up and name changes;
- `refresh_tokens`: no access;
- `shops`: status, reason and featured are staff-only;
- `verifications`: insert of `shop_id` only, every change through `submit_verification` / `review_shop`;
- 20 SECURITY DEFINER functions;
- `PUBLIC` has EXECUTE on none;
- `vb_mailer`: USAGE on the schema plus three outbox functions, nothing else.

## Running the collector on a hosted database

It is read-only and prints no secret. It does print object and role names, so treat the output as internal. Running it on Supabase still needs the owner's written approval.

Expected differences on hosted:
- `database …` lines; on Supabase, `PUBLIC` keeps `TEMPORARY` (pending hosted TEMP approval);
- `schema public` / `schema extensions` lines, which list Supabase's platform roles.

Every `voxbazaar` line must match the stage's allow-list.

**Not yet verified on PostgreSQL 17.** The sandbox has only PG16 (RISK_REGISTER.md PG17). Generate one PG17 baseline on a disposable PG17 replica before any hosted comparison.
