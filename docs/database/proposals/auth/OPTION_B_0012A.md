# 0012a credential verifier: inert draft for review (RT01 / Option B, revision 10)

Date: 2026-11-16. Status: **INERT DRAFT.** Owner decisions of 2026-11-16 09:41 and 10:01 (draft-only scope kept). 09:41: "approved for draft design and local preparation only … Do not execute or promote 0012a into the active migration manifest."

| | |
| --- | --- |
| Draft | [`0012a_credential_verifier.sql.draft.txt`](0012a_credential_verifier.sql.draft.txt), SHA-256 pinned in [`executor/candidates-0012a-draft.json`](executor/candidates-0012a-draft.json) |
| Reverse | [`0012a_credential_verifier.down.sql.draft.txt`](0012a_credential_verifier.down.sql.draft.txt) |
| Local tests | [`run-tests-0012a.sh`](run-tests-0012a.sh.draft.txt) (O-B00 … O-B24), API side in Bun: [`spike/credential-tool.ts`](spike/credential-tool.ts.draft.txt) |
| Privileges | [`privileges/baseline-0012a.txt`](privileges/baseline-0012a.txt), change from 0011: [`privileges/diff-0011-to-0012a.txt`](privileges/diff-0011-to-0012a.txt); pins [`privileges/reviewed-functions-0012a.txt`](privileges/reviewed-functions-0012a.txt) |
| Not in | `apps/api/db/migrations/manifest.json`, `executor/candidates.json` (still 0008–0011; checked by test O-B00a), any hosted project |

## 0. Local execution: owner ruling of 2026-11-16 10:01

- 0012a was applied, tested and reversed only on new, empty, local, throwaway PostgreSQL 16.15 clusters. It was never run on any Supabase project.
- The owner allows that run to be **retained as historical local test evidence**, after verification of target, commands, rollback and cleanup. That verification is in [`EXECUTION_RECORD_0012A.md`](EXECUTION_RECORD_0012A.md).
- It is **not** authorization for further execution. 0012a has not been run since, and will not be run again without explicit, environment-specific approval.
- 0012a stays inactive: outside `candidates.json` and outside the manifest.
- Order: **0011 → 0012** is kept (B9). Moving 0012a ahead of 0011 would need a separate dependency and compatibility review.

## 1. What 0012a does, and what it does not do

| Adds (nothing is revoked) | Purpose |
| --- | --- |
| table `user_credentials (user_id, params, salt, verifier, updated_at)` | `verifier = SHA-256(raw Argon2id digest)`. `params` = `$argon2id$v=19$m=…,t=…,p=…$`. `vb_app` and `vb_mailer` have **no** privilege. RLS is on, with no policy |
| table `credential_secrets (id = 1, dummy_key)` | 32 random bytes for the dummy salt of unknown emails. No privilege for anyone but the owner |
| backfill | every `users.password_hash` is split **in place**. No password reset is needed (O-B03, O-B04) |
| trigger `users_sync_credential` (AFTER INSERT OR UPDATE OF `password_hash`) | the existing writers keep working **unchanged** and keep the verifier in sync: sign-up, seller sign-up, `create_staff_user`, `bootstrap_super_admin`, `complete_password_reset` (O-B12, O-B13). An unparseable PHC string is refused (O-B14) |
| `login_parameters(email) → (params, salt_b64)` | gives the API what it needs to derive the digest. Unknown email → a dummy salt that is stable per email, with the same parameters (O-B08) |
| `login_with_digest(email, digest) → (user_id, session_id, refresh_token)` | throttle, comparison under the account lock, failure counting, then the same session issue as `issue_verified_login` |
| `become_seller(user_id, sid, shop_id)`, `submit_verification(user_id, sid, shop_id, data)` | SH1: the request's session must be a live session of that user (O-B17, O-B18) |

**Not in 0012a** (this is 0012b, which needs separate approval; see [`OPTION_B_0012B_GATES.md`](OPTION_B_0012B_GATES.md)):
- revoking `issue_verified_login`, or SELECT on `users.password_hash`, from `vb_app`;
- stripping the digest from `password_hash`;
- revoking the old seller forms.

**Therefore RT01 / R10 stays HIGH / OPEN after 0012a.** Test O-B19 reproduces it on purpose.

**Simplification against the earlier analysis.** [`handoff/OPTION_B_IMPLEMENTATION_ANALYSIS.md`](handoff/OPTION_B_IMPLEMENTATION_ANALYSIS.md) §2 listed `register_with_digest` and digest variants of `complete_password_reset` and `create_staff_user`. They are **not needed**: the API can build the same PHC string from parameters, salt and digest, and the trigger derives the verifier from it. So in 0012a the writers keep their signatures. In 0012b, a BEFORE trigger will strip the digest on write (see the 0012b document, §2).

## 2. Credential security analysis

| Property | How | Evidence |
| --- | --- | --- |
| A database leak does not make offline attacks cheaper | an attacker still pays one Argon2id per guess: `verifier = SHA-256(Argon2id(password, salt))` (B6) | design |
| `vb_app` cannot read verifiers or the dummy key | no grant; RLS without policy as a second line | O-B15, PV0012a |
| No digest or password is stored or logged by the database | only `sha256(p_digest)` is compared; the digest is a bound parameter | design; logging gates in 0012b §1 |
| Unknown email ≡ wrong password | same parameters, a salt of the same length, stable per email, one counted failure, no row | O-B08, O-B09 |
| Lockout before comparison | `VBX_LOCKED` for known and unknown emails alike; the right password does not help while locked | O-B10 |
| Disabled account | `VBX_FORBIDDEN`, as today | O-B11 |
| Race with a password change | the account row is locked (`FOR NO KEY UPDATE`) before the verifier is read; a concurrent reset commits the new verifier in the same transaction as the hash | design (lock order: account first) |
| Timing of the comparison | it compares SHA-256 outputs of the caller's input, so a timing difference reveals nothing usable. There is no early exit on unknown email: both paths take one indexed read and one counted failure | design |
| **Residual, until 0012b** | `vb_app` can still read `password_hash` (which includes the digest) and call `issue_verified_login` | O-B19 (INFO, expected) |

**What 0012a introduces that is password-equivalent:** the raw digest sent by the API. It is equivalent to today's PHC string (which `vb_app` can already read), so 0012a adds no new exposure. It becomes the **only** secret path after 0012b, which is why B4 (logging) is a gate there.

## 3. API compatibility impact

| Area | With 0012a applied, before any API change | After the API release that uses 0012a (flag on) |
| --- | --- | --- |
| Paths, fields, status codes | unchanged | unchanged |
| Sign-in | today's `checkPassword` + `issue_verified_login` keep working | `login_parameters` → derive the digest in Bun (`node:crypto.argon2`, async) → `login_with_digest`. 0 rows → 401; `VBX_LOCKED` → 429; `VBX_FORBIDDEN` → 403 (as today) |
| Sign-up, seller sign-up | unchanged (direct INSERT, trigger syncs) | after the INSERT, sign in with `login_with_digest(email, digest)` instead of `issue_verified_login` (the API has just computed the digest) |
| Password reset, staff creation | unchanged (PHC string) | unchanged |
| Seller apply / verification | old forms keep working | send `sid`: `become_seller(user, sid, shop)`, `submit_verification(user, sid, shop, data)`; `42501 VBX_SESSION_INVALID` → 401 |
| `select * from users` (6 places) | unaffected | unaffected. They must be changed **before 0012b** (column privilege) |
| Startup check (`assertAuthSchema`) | — | add `has_function_privilege` for the four new functions |

No API change is needed to apply 0012a, and none is needed to reverse it while the flag is off.

## 4. Privilege changes (machine-checked)

The difference between `baseline-0011.txt` and `baseline-0012a.txt` ([`diff`](privileges/diff-0011-to-0012a.txt)) is:

- **Grants:** EXECUTE to `vb_app` on 4 functions: `login_parameters(text)`, `login_with_digest(text,bytea)`, `become_seller(text,text,text)`, `submit_verification(text,text,text,jsonb)`.
- **Unchanged:** no table grant, no grant to `PUBLIC` or `vb_mailer`, nothing revoked.
- **Owner-only:** `phc_split`, `users_sync_credential` and `migration_0012_precheck` have no grant.
- **Also added:** 2 owner tables with RLS enabled, and 1 trigger on `users`.
- **Verifier:** `verify-staff-functions.sql` lists the 4 new entry points by full signature. No violation; 27 pins.

## 5. Negative and positive tests (local throwaway PostgreSQL 16, through the repository executor)

| Id | Check |
| --- | --- |
| O-B00a/b | the default list still has 4 candidates; the separate draft list pins 0012a; policy v4 accepts it |
| O-B01 | precheck refuses if any hash does not parse (count reported); nothing recorded |
| O-B02, O-B03 | applies; every account has a credential row that rebuilds its PHC prefix |
| O-B04, O-B05 | an existing account with a **real `Bun.password` hash** signs in with its old password; email normalisation |
| O-B06, O-B07 | wrong password, NULL or 1-byte digest: no row, failure counted |
| O-B08, O-B09 | unknown email: indistinguishable parameters and salt shape; counted like a wrong password |
| O-B10 | lockout after 10 failures, also for unknown emails |
| O-B11 | disabled account refused |
| O-B12 – O-B14 | legacy sign-up and reset keep the verifier in sync; old password stops working after reset; unparseable PHC refused |
| O-B15, O-B16 | `vb_app` / `vb_mailer` denied on both tables and the helpers; `PUBLIC` executes no `voxbazaar` function |
| O-B17, O-B18 | SH1: forged `sid` and another user's live `sid` refused |
| O-B19 | RT01 still reproducible (INFO, by design) |
| O-B20 – O-B24 | reverse restores the post-0011 fingerprint, privileges and pins exactly; history back to 0011; accounts kept; the old path still works after a password change made while 0012a was live; re-apply reproduces the same schema; re-run is a no-op |

Result: see [`TEST_RESULTS.md`](TEST_RESULTS.md), revision 10.

## 6. Rollback plan

| Situation | Action | Data effect |
| --- | --- | --- |
| 0012a applied, API flag off | run the reverse draft (latest-only guard; one transaction as `vb_owner`) | none: `password_hash` was never changed; verifiers are derived data |
| API flag on | switch the flag off first (the old path still works: O-B22), then reverse | sessions already issued stay valid |
| 0012b applied | **reverse refused** (latest-only guard). 0012b is one-way for credentials | see [`OPTION_B_0012B_GATES.md`](OPTION_B_0012B_GATES.md) §4 |

## 7. Risks B1–B8 (status for 0012a)

| Id | Risk | Severity | 0012a status |
| --- | --- | --- | --- |
| B1 | the API's digest differs from the stored one, so nobody can sign in | High (at 0012b) | **Tested** with real `Bun.password` hashes and the API's runtime (O-B04, O-B12, O-B13). Harmless in 0012a, because the old path remains. Gate for 0012b: zero mismatches in production canaries |
| B2 | PHC edge cases (padding, other `m/t/p`, non-Argon2id rows) | Medium | precheck refuses with a count (O-B01); the parser takes `m ≤ 7 digits`, `t, p ≤ 3`, salt 8–64 B, digest 4–128 B; the trigger refuses at write time (O-B14) |
| B3 | account enumeration through `login_parameters` | Medium | dummy salt (HMAC of the email); same parameters and length (O-B08). **Residual:** if the real parameters are ever upgraded, unknown emails must follow the new default, so the constant in `login_parameters` has to change with `hashPassword()` (documented) |
| B4 | the digest is password-equivalent and must never be logged | Medium | no change in 0012a (today's PHC string is equivalent and already readable). L1/L2 (`log_parameter_max_length`, `auto_explain`) are a **0012b gate** |
| B5 | 0012b is one-way | Medium | 0012a is reversible (O-B20 – O-B23). 0012b is not drafted |
| B6 | offline attack cost after a leak | — | unchanged (Argon2id per guess) |
| B7 | Node 22 target stack vs `node:crypto.argon2` | Low | the API runs on Bun 1.4.4 (tool uses `node:crypto.argon2` in Bun). If it moves to Node 22: hash-wasm in a worker pool, with the same equivalence test |
| B8 | seed and test tooling insert `password_hash` directly | Low | **resolved by design:** the trigger syncs any PHC insert, so `db/seed.ts` can stay as it is until 0012b |

**New items found while drafting**

| Id | Finding | Proposal |
| --- | --- | --- |
| B9 | **Numbering dependency** (owner 10:01: keep 0011 → 0012). The executor applies migrations in order, so 0012 can only be applied after 0011, the reset cutover. That cutover is not approved and needs the revision 9 mailer. RT01 therefore cannot close before the reset cutover unless the drafts are renumbered | **decided: order kept.** Renumbering only after a separate dependency and compatibility review |
| B10 | the dummy key lives in the database: a database-level leak lets an attacker tell real salts from dummy ones | accepted: such a leak exposes the account list anyway |
