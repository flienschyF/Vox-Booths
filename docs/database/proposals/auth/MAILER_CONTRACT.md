# Secure mailer contract and password-reset maintenance cutover

**Independent alternative on Revision8, not the unavailable Database Team Revision9:** both callbacks require the current claim token and a live five-minute lease, checked atomically with `clock_timestamp()` after acquiring the row lock. Expiry rejects completion and failure without requiring reclamation. Expired final attempts are dead-lettered on the next claim sweep with delivery outcome explicitly uncertain. See [INDEPENDENT_HARD_EXPIRY.md](INDEPENDENT_HARD_EXPIRY.md) for current validation and duplicate-delivery limits; historical Revision8 evidence below is not inherited.

Revision 5, 2026-11-13. Status: **proposal**. Today's application has **no working reset-email worker**, so password reset stays **unavailable** until the cutover in §6. The day-to-day operation (worker loop, failure handling, monitoring) is in [MAIL_WORKER_RUNBOOK.md](MAIL_WORKER_RUNBOOK.md); this document is the contract between the database, the API and the worker, plus the cutover plan.

## 1. Parties and what each may do

| Party | Database role | May | May not |
| --- | --- | --- | --- |
| API | `vb_app` | after 0011 only: `request_password_reset(email)` → nothing; `complete_password_reset(token, argon2id_hash)` → user id | read or write `password_resets` or `mail_outbox`; see a raw reset token; execute the outbox functions |
| Mail worker | `vb_mailer` (`LOGIN NOINHERIT`, its own credential) | `claim_outbox(limit)`, `complete_outbox(id, claim_token)`, `fail_outbox(id, claim_token, error)`; `USAGE` on schema `voxbazaar` | read any table; create reset links; see accounts, sessions or tokens other than the claimed mails |
| Operator | `vb_migrator`, then `SET ROLE vb_owner` | create `vb_mailer` and rotate its credential; send the canary (§6); apply and reverse 0011 | none of this without written owner approval on hosted environments |

The privilege facts are pinned in `privileges/baseline-0009.txt` to `baseline-0011.txt`: `vb_mailer` has exactly `schema voxbazaar USAGE` plus EXECUTE on the three outbox functions. `vb_app` gets EXECUTE on the two reset functions only in `baseline-0011.txt`.

## 2. Messages

| Field | Guarantee |
| --- | --- |
| `id` | bigint; pass back unchanged to `complete_outbox` / `fail_outbox` |
| `claim_token` | revision 6: identifies this lease; required by `complete_outbox` / `fail_outbox`. A worker whose lease was taken over can no longer mark the mail (E21) |
| `to_email` | the account's email at request time; lower-case and trimmed, enforced by `users_email_normalized` (revision 6) |
| `template` | `password_reset` (CHECK constraint; new templates need a migration) |
| `payload` | `{"token": "<64 hex>"}`; the raw single-use link token. **A credential**: never log it, never put it in an error, never store it outside the outgoing message. |

**Link format** (worker side, as today's email): `<web url>/reset-password?token=<token>`. The web page posts it to `/api/auth/password-reset/confirm`.

## 3. Database guarantees (tested)

- **Claim-generation fencing (revision 6/7; owner finding MAILER_STALE_ACK_ACCEPTED in PR #67).** Every successful `claim_outbox` starts a new claim generation and returns its `claim_token`. Only the hash of the newest token is stored. `complete_outbox` and `fail_outbox` act only when the presented token belongs to the newest generation, so a worker whose lease was taken over can neither complete, fail, release nor dead-letter the mail. The id-only acknowledgement of revision 5 no longer exists, and the mail worker must not be built against it. Tested with separate worker connections:

  | Test | Situation | Result |
  | --- | --- | --- |
  | L24 | an old worker acknowledges while a newer worker is reclaiming (row lock held) | refused once the reclaim commits; its failure report is refused too; the new claim completes once |
  | L25 | lost acknowledgement | the mail is offered again after the lease (second attempt); the newest claim completes; the old worker's retried ack is refused |
  | L26 | expired claim that nobody took over | callback is refused; a fresh claim with a new token can complete (independent alternative) |
  | L27 | two simultaneous acks with one token | exactly one succeeds |
  | L28 | five stale failure reports | cannot release, dead-letter or annotate a newer claim |
  | E21 | stale-token unit case | refused |
- **One lease at a time.**
  - Two workers never hold a lease on the same mail at once: `FOR UPDATE SKIP LOCKED` (L23).
  - A claim is a **5-minute lease**. A crashed worker's mail is offered again after it expires (E10).
  - Delivery is therefore **at least once**: a worker still sending after its lease expired can cause a second send (L25). A send must therefore finish well inside 5 minutes, and the provider call should carry an idempotency key, for example the mail id, where the provider supports one.
- **Bounded retries.** At most 5 attempts. After the 5th failure the mail is dead, its token is cleared and an audit row is written (E12).
- **Expiry.** A link older than 1 hour is never sent; it is cleared at the next claim (E13). Reset tokens expire after 1 hour and work once (E06, E07).
- **Final states clear the token.** Sent, dead and expired all set `payload = {}` (E12–E14). A second `complete_outbox` changes nothing (E14).
- **Isolation.** Rate limit of 3 links per account per hour. The response is the same for unknown emails, and nothing is queued for them (E02, E08). `vb_mailer` cannot create links (E17) or read tables (E15, E16).
- **Atomic session revocation.** A completed reset, in one transaction:
  - stores the new Argon2id hash;
  - revokes every login session, refresh token and staff session of the account;
  - clears the sign-in throttle.

  The `sid` check then fails at once for every access token (E05, K20).

## 4. Worker obligations

1. Use bound parameters only (R1). Set `statement_timeout` and `lock_timeout` to 3 s or less (R2). Never log `payload`, the composed message or the link (R3).
2. Call `complete_outbox` only after the provider has **accepted** the message. On any error, call `fail_outbox` with a short provider error **without the token**.
3. Claim small batches (10) every few seconds. Two or more workers may run.
4. Keep the `vb_mailer` credential in the worker's own secret store, never in the API's.
5. Expose health to ops: last successful claim, pending count, dead count in the last 24 hours (runbook query).

## 5. API obligations

- **Before 0011:** `POST /api/auth/password-reset` and `/confirm` stay behind the feature flag and answer with an explicit "unavailable" error. The code and status (for example 503) are the backend's decision, recorded in `docs/API_CONTRACT.md`. They must not fall back to today's direct token insert, which 0010 revokes anyway.
- **After 0011, same paths and fields as today:**
  - `POST /api/auth/password-reset` calls `request_password_reset` and always answers `{ sent: true }`.
  - `POST /api/auth/password-reset/confirm` calls `complete_password_reset` with the Argon2id hash computed in the API.
  - Error mapping is in BACKEND_COORDINATION.md §3.

## 6. Maintenance cutover plan (0011)

**Preconditions (all in writing, before the window):**
- 0008–0010 applied;
- the API release with the reset flag **off** deployed;
- the worker deployed with its `vb_mailer` credential;
- the logging review re-run (SUPABASE_LOGGING_REVIEW.md, recommendation 3);
- a named test staff mailbox;
- owner approval naming the environment, the file `0011_password_reset_cutover.sql` and its SHA-256.

**Window (one operator, one observer):**

| Step | Action | Check | If it fails |
| --- | --- | --- | --- |
| 1 | Snapshot state: run `privileges/collect.sql` and compare with `baseline-0010.txt`; record `max(id)` of `schema_migrations` | equal; `0010` | stop; nothing changed |
| 2 | Canary: operator session (`vb_migrator`, `SET ROLE vb_owner`) calls `request_password_reset('<test staff mailbox>')` | one pending mail | stop; investigate. The canary expires in 1 hour on its own |
| 3 | The worker claims and sends the canary; the mailbox receives it | `sent_at` set, payload empty, mail received | stop the worker; see §7 R2. Do not continue |
| 4 | The operator takes the token from the received mail and, in the operator session, calls `complete_password_reset(token, <Argon2id hash made on the operator's machine>)`. Then they sign in with the new password through the API | sessions of the test account revoked; sign-in works | §7 R3 |
| 5 | Apply **0011** with the executor. Its precheck requires 0010, `vb_mailer` able to claim, and a reset mail sent within 24 h | executor prints `APPLIED 0011_password_reset_cutover.sql`; `collect.sql` equals `baseline-0011.txt` | executor refused: nothing recorded; fix the reason or abort |
| 6 | Turn the API reset flag **on**; run one end-to-end reset with a second test account | 200 response, mail received, reset works | flag off (§7 R1) |
| 7 | Watch for 30 minutes: pending count, dead count, worker errors, 5xx on reset routes | no dead mails, pending drains | §7 R1 or R2 |

## 7. Rollback and recovery

| Id | Situation | Action | Data effect |
| --- | --- | --- | --- |
| R1 | The API path misbehaves after the cutover | Turn the reset flag off. If needed, the operator runs `0011_*.down.sql.draft.txt` (revokes the two grants and removes the 0011 history row; it refuses unless 0011 is the latest). Tested: RB01a; privileges equal `baseline-0010.txt` | queued mails are still delivered, or expire within 1 hour; no tokens are exposed |
| R2 | The worker cannot send (provider down, bad credential) | Stop the worker; R1 if users are affected. Mails retry up to 5 times, then die with their token cleared | users request a new link later |
| R3 | A completed reset does not end sessions or the new password does not work | R1 at once, then investigate with the test results E05/K20 as the reference | none beyond the test account |
| R4 | `vb_mailer` credential leaked | Rotate it (operator, owner approval). Optionally R1 until rotated. Exposure: only unsent mails younger than 1 hour | affected users request new links |
| R5 | 0011 applied in the wrong environment or by mistake | R1 (reverse draft), then a written incident note | none |

**API rollback after 0010 (backend coordination, revision 7).** Old API workers do not check `sid`. Running them again needs:
- owner-approved rotation of the JWT signing key (forced sign-in);
- complete draining of the new workers.

Prefer a forward fix.

**Order of reversal if everything must go back:** 0011 → 0010 → 0009 → 0008. Each reverse draft refuses unless it is reversing the latest applied migration (RB00). Before 0010 is applied, rolling back the API release alone is enough.
