# Revision 8 test window: final handoff for closure

Date: 2026-11-16. Owner decision of 09:41, item 4: the window "remains open pending final handoff". This page is that handoff.

**Nothing in it pushes, changes or closes anything.** The frozen revision 8 source stays as published until the owner explicitly approves the closure.

## 1. Final source and evidence hashes

### 1.1 Frozen revision 8 (published, unchanged)

| Item | Value |
| --- | --- |
| Git tree of the revision 8 commit (identity to check; the GitHub commit hash differs because it was re-authored) | `4dcbb88ee3c0ccde5fc9e53a69a33f81e7d50549` |
| Check on the branch | `git rev-parse "HEAD^{tree}"` must print the tree above |
| Candidate 0008 | `633ff2090e1b3d77f14731cf2d837682937af1203d0afaf77ceb012678a87159` |
| Candidate 0009 (revision 8) | `e88fd8e4fecae0b156d2ed13e03b2e6a98649dfa4a5391c40bfbb105128d2e39` |
| Candidate 0010 | `da5ce8feecbd138ccc9713580df6455b78f03dba44602123f1bc962eace53b16` |
| Candidate 0011 | `4f28e22683c154ea537055b1fcda6d6da2a0d4d95edde921d69e3a70fbd5e4c9` |
| `TEST_RESULTS.md` at revision 8 (334 PASS) | SHA-256 `32a15a9e820d273962f7107ecd2847f6c1972c6eeed78cec3dcb8e605bad6a9f` |
| `privileges/baseline-0011.txt` at revision 8 | SHA-256 `684fdf2a0cd5d27349ba21f4ea44956a3b3e542b3802d4cd8f33cd074c1de7a1` |
| Backend handoff probe output (`handoff/contract-probes-result-r8.txt`) | SHA-256 `1b4a8f196ddc21d5a677e792d5a6f194dcdf9ca927a0ea14a1b0f7d22d67f90e` |
| Owner's PG17 run on revision 8 (16 PASS / 2 FAIL / 3 BLOCKED / 1 NOT RUN) | in the private evidence store (not in Git, by instruction) |

### 1.2 Prepared, not published

| Package | Applies on | Resulting tree | File SHA-256 |
| --- | --- | --- | --- |
| `pr62-revision9.patch` (mailer hard expiry) | revision 8 tree `4dcbb88e…` | `6b035ebef8895b79aa371af57ae7ab5c0a9f879d` | `552ffa694efebbef6f041e3e9bc7cc58fba6fe07a206fa211a19c10840ad94a7` |
| `pr62-r8-handoff-docs.patch` (documents only) | revision 9 tree `6b035ebe…` | `47c9739dce960df4a73854e80cf0704fc40f7dd7` | `4fffcd6937595edb8521f8ce71037746afe0e804e2121d69a19d760e6ba60403` |
| revision 10 patch (this page is part of it) | tree `47c9739d…` | stated in the package's `MANIFEST.txt` and PR comment (a file cannot contain the hash of the tree it is in) | the same |

The revision 9 candidate 0009 is `a17e402fd77512c41e33f6683a399d5faace6c965a9543fdf906bebecd000493`; 0008, 0010 and 0011 are unchanged.

## 2. AI cross-session review results and remaining findings

| Review | Scope | Result |
| --- | --- | --- |
| #1 (AI sub-agent, revision 5) | candidates, executor, policy, tests | 15 findings, fixed in revision 6 |
| #2 (AI sub-agent, revision 8; ran the suite itself: 334 PASS) | policy v2/v3, candidates, collector, verifier, rollback | no Critical, High or Medium. One Low (L-1). F1–F15 hold, except the F4 overstatement |
| Owner PG17 (revision 8) | hosted-equivalent gate | 2 FAIL: RT01 (by design), mailer hard expiry |
| Backend PR #67 gate | API against revision 8 | RT01 FAIL (by design); MAILER_STALE_ACK fixed in revision 6 |

"AI cross-session review" means a separate AI sub-agent of the same model, started without the authoring context ([`../DEVELOPMENT_TIMELINE.md`](../DEVELOPMENT_TIMELINE.md)). It is not a human review.

| Remaining finding | Severity | Where it stands |
| --- | --- | --- |
| RT01 / R10: `vb_app` can mint buyer and seller sessions | **HIGH / OPEN** | 0012a inert draft prepared (revision 10). 0012b not approved. Must be resolved before production |
| Mailer hard expiry | Medium | fixed in revision 9 (local). **Must be verified on PG17 before any 0011 cutover approval** |
| L-1 policy shapes | Low | fixed in revision 10 (policy v4); 144 cases including bypass variants; one more form (schema `CREATE`/`ALL`) refused after the cross-check. Revision 8's files are untouched |
| SQL guard `check-sql-proposals.mjs` | process | fails on revision 8; corrected in revision 10 ([`SQL_GUARD_CORRECTION.md`](SQL_GUARD_CORRECTION.md)) |
| 0011 precheck gaps G1–G4 | Low–Medium | documented in [`RESET_0011_VALIDATION.md`](RESET_0011_VALIDATION.md) §3; G3 = the hard-expiry requirement above |
| B9 numbering dependency (0012 after the 0011 cutover) | decision | [`../OPTION_B_0012A.md`](../OPTION_B_0012A.md) §7 |

## 3. Revision 8 → revision 9 compatibility and dependencies

| Aspect | Change |
| --- | --- |
| Files | only candidate 0009's three outbox function bodies (`claim_outbox`, `complete_outbox`, `fail_outbox`), the tests that cover them (L26 rewritten, L29–L33 new), their documents, and the three `src-md5` lines in baselines 0009–0011 |
| Signatures, return types, grants | **unchanged**. The privilege baselines differ only in the three `src-md5` values |
| Who is affected | the mail worker (`vb_mailer`) only. An expired claim can no longer complete or fail a mail, and an expired 5th attempt is dead-lettered |
| Backend API (`vb_app`) | **not affected**. No function `vb_app` calls changed. The four handoff functions are byte-identical |
| Dependencies | revision 9 needs revision 8 (patch base). 0011 must not be cut over with revision 8's mailer (G3). The mail worker must be built to MAILER_CONTRACT.md §3a |
| Revision 10 on top | adds files (0012a draft, runner, tests, documents); changes the SQL policy (stricter shapes), the candidate executor (`VBX_CANDIDATES`, default unchanged) and the verifier's reviewed list (four new signatures; output unchanged at 0008–0011). The 0008–0011 candidates are unchanged: 339 PASS, as in revision 9 |

## 4. Backend and Security teams' active work: not disrupted

| Team's work | Why it is not disrupted |
| --- | --- |
| Backend adapters against the handoff contract (`review_shop`, `submit_verification`, `create_staff_user`, `open_staff_session`) | the same functions, byte for byte, in revisions 8, 9 and 10 |
| Backend PR #64–#67 session model (`issue_verified_login`, `auth_session_active`, `staff_token_bound`, `session_for_refresh`) | unchanged; 0012a revokes nothing |
| Backend reset mapping (503 before 0011) | unchanged; no reset grant |
| Security team's PG17 gate | revision 8 stays frozen; the window closes only on the owner's word |
| SQL policy v4 | stricter only for **migration files** (statement shapes); all repository migrations 0001–0007 and candidates 0008–0011 still pass `--check`. A new backend migration that uses `ALTER TABLE … RENAME`, `SET SCHEMA`, `GRANT … WITH GRANT OPTION` or `ON ALL TABLES IN SCHEMA` would now be refused; none exists |
| Hosted projects | nothing applied, granted, created or activated; both existing Supabase projects preserved |

## 5. Publishing sequence

Superseded by [`READINESS_REPORT.md`](READINESS_REPORT.md) §6 (owner decision of 10:01: guard correction, secrets scan and the PG17 gate added; the three patches published together).
