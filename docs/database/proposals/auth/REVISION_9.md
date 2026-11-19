# Revision 9 proposal: mailer hard lease expiry (prepared 2026-11-14)

**Status.** Proposal only, prepared in isolation on local disposable clusters (owner decision 2026-11-14).
- Revision 8 stays frozen, and its evidence is unchanged: tree `4dcbb88ee3c0ccde5fc9e53a69a33f81e7d50549`.
- This revision is to be pushed only after the revision 8 test window is formally closed.
- Not authorized: manifest promotion, hosted migration, merge, mailer activation, deployment, payment activation.
- RT01 / Option B is separate and unapproved.

## What changes against revision 8

| Item | Revision 8 | Revision 9 |
| --- | --- | --- |
| `complete_outbox(id, claim_token)` / `fail_outbox(id, claim_token, error)` | act if the token is the current generation's | act only if, **atomically**, (1) the token is the current generation's **and** (2) its lease has not expired, checked against the database clock at the call |
| expired, unreclaimed acknowledgement | accepted (revision 8 test L26; owner's PG17 run: "mailer hard-expiry" FAIL) | refused; the same mail and link are offered again (L26) |
| last (5th) attempt whose lease expired | would be stuck with hard expiry (never offered, never dead) | dead-lettered by the next claim run, link cleared, audited (L33) |
| function signatures, return types, grants, other functions, tables | — | **unchanged**: no backend code change is needed, only the worker's timing rules (MAILER_CONTRACT.md §3a) |

**Changed candidate:** only **0009** (two function bodies plus the claim run).

| File | Revision 8 SHA-256 | Revision 9 SHA-256 |
| --- | --- | --- |
| 0008 | `633ff2090e1b3d77f14731cf2d837682937af1203d0afaf77ceb012678a87159` | `633ff2090e1b3d77f14731cf2d837682937af1203d0afaf77ceb012678a87159` (unchanged) |
| 0009 | `63a37f38252ce225b4399b21da3a56ec18154b1f74402530c87b9610b7731f57` | `a17e402fd77512c41e33f6683a399d5faace6c965a9543fdf906bebecd000493` |
| 0010 | `da5ce8feecbd138ccc9713580df6455b78f03dba44602123f1bc962eace53b16` | `da5ce8feecbd138ccc9713580df6455b78f03dba44602123f1bc962eace53b16` (unchanged) |
| 0011 | `4f28e22683c154ea537055b1fcda6d6da2a0d4d95edde921d69e3a70fbd5e4c9` | `4f28e22683c154ea537055b1fcda6d6da2a0d4d95edde921d69e3a70fbd5e4c9` (unchanged) |
| reverse drafts | — | unchanged (0009 reverse `9f6856ed69b9b34cff6eca3e5a0a15591a17432c673ddca62ba6616cbef1343f`) |

The privilege allow-lists (`baseline-0009/0010/0011.txt`) change only in the three `function-meta` source-md5 lines of `claim_outbox`, `complete_outbox` and `fail_outbox`; no grant changes. The staff-function pins (`reviewed-functions-*.txt`) are unchanged: these functions are executable by `vb_mailer`, not `vb_app`.

## Regression tests added or changed

New or changed: L26 (now: refused and re-offered), L29, L30, L31, L32, L33. Unchanged and still passing: L23, L24, L25, L27, L28, E10–E14, E21. Details: MAILER_CONTRACT.md §3a.

## Duplicate delivery and recovery

Hard expiry adds exactly one duplicate-delivery case (D1: a send that completed after its lease expired is offered again). The full case list, the worker timing rules and the recovery policy are in MAILER_CONTRACT.md §3a:
- provider timeout ≤ 60 s;
- send ≤ 2 min;
- no send started with less than 2 min of lease left;
- idempotency key = mail id;
- late acknowledgements are logged without payload;
- no manual resend of dead letters.

## Evidence

- `run-tests.sh` on a new local **PostgreSQL 16** cluster: **339 PASS, 0 FAIL** (TEST_RESULTS.md).
- `bun run test:offline`: see the PR comment for the count on this tree.
- **PostgreSQL 17:** not run by the database team (no PG17 binary in the sandbox). The owner's PG17 environment should re-run its candidate gate against this revision.
  - Expected change against revision 8: the mailer hard-expiry check passes.
  - RT01 still fails (unchanged, by design).
  - The BLOCKED / NOT RUN items depend on the backend adapters and are unaffected.

## Rollback considerations

- Not promoted: rolling back means keeping the revision 8 candidate (`executor/candidates.json` at tree `4dcbb88…`).
- If promoted later: the change is function bodies only, with no data, grant or signature change. A forward fix replaces them; the 0009 reverse script stays valid as it is.
- A worker built to revision 8's timing would still work under revision 9. It would only see more `false` acknowledgements when it overruns its lease, which is safe.
