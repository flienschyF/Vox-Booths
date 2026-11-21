# Readiness report: revision 8 test-window closure and publication (2026-11-16)

Requested by the owner at 10:01. **Status: not ready to close the window yet.** Two gates are still open:
- the automated secrets scan;
- the PostgreSQL 17.11 run.

Neither can be done in the AI workspace (§4, §3). Everything else asked for is in place. **RT01 / R10 HIGH / OPEN. Integration NO-GO.** No hosted change, grant, reset cutover, mailer activation, merge or deployment.

## 1. Source and evidence hashes

| Object | Identity |
| --- | --- |
| Revision 8, published and frozen | tree `4dcbb88ee3c0ccde5fc9e53a69a33f81e7d50549` |
| Revision 9 (`pr62-revision9.patch`, SHA-256 `552ffa694efebbef6f041e3e9bc7cc58fba6fe07a206fa211a19c10840ad94a7`) | tree `6b035ebef8895b79aa371af57ae7ab5c0a9f879d` |
| Handoff documents (`pr62-r8-handoff-docs.patch`, SHA-256 `4fffcd6937595edb8521f8ce71037746afe0e804e2121d69a19d760e6ba60403`) | tree `47c9739dce960df4a73854e80cf0704fc40f7dd7` |
| Revision 10 (this patch) | tree and patch SHA-256 in the package's `MANIFEST.txt` (a file cannot contain its own tree hash) |
| Candidates 0008 / 0010 / 0011 (all revisions) | `633ff209…7159` / `da5ce8fe…3b16` / `4f28e226…c4e9` |
| Candidate 0009 | r8 `e88fd8e4…2e39`; r9 and r10 `a17e402f…0493` |
| Inert draft 0012a / reverse | `400de384…1942` / `f06c42b3…56a3` |
| Guard `check-sql-proposals.mjs` (unchanged) | `a497beb0…2270` |
| Local run outputs (PG16.15, 09:52–09:54) | 0012a `4bac783c…acf5`; main suite `743d91ad…4342` (in `TEST_RESULTS.md`) |
| Revision 8 evidence | `TEST_RESULTS.md` `32a15a9e…6a9f`; `baseline-0011.txt` `684fdf2a…e7a1`; handoff probe output `1b4a8f19…f90e` |
| Owner's PG17 results on revision 8 | private evidence store (not in Git) |

Full-length values: [`TEST_WINDOW_CLOSURE.md`](TEST_WINDOW_CLOSURE.md) §1 and `MANIFEST.txt`.

## 2. SQL guard (`node scripts/security/check-sql-proposals.mjs`)

| Tree | Result |
| --- | --- |
| revision 8 (published), revision 9, handoff documents | **exit 1**: 180–181 executable tooling files in the documentation-only folder |
| revision 10 before the correction | **exit 1**: 182 files |
| **revision 10 corrected** | **exit 0**: "SQL proposal guard passed: 4 unchanged documentation archives; no executable drafts or execution-entry references." |

- **Cause:** the database team's process miss, since AUD-01 r1. CI does not run the guard.
- **Correction:** repository convention (`.draft.txt`, run from a temporary copy). The guard, the archive manifest and the entry points are unchanged; the round trip is byte-identical.
- Details: [`SQL_GUARD_CORRECTION.md`](SQL_GUARD_CORRECTION.md).

## 3. PostgreSQL 16 / 17 compatibility

| Item | Result |
| --- | --- |
| PostgreSQL 16.15, local throwaway | 339 PASS (0008–0011), 31 PASS (0012a), before the 10:01 decision |
| PostgreSQL 17.11 | **not run**: not authorized (it would execute 0011 / 0012a), and not installable in this workspace. Procedure prepared: [`PG17_VALIDATION.md`](PG17_VALIDATION.md) |
| Static PG16 → PG17 review | no difference expected: MAINTAIN is handled by the collector, and there is no `GRANT ALL`, no expression index and no removed setting. The owner's revision 8 PG17 run had no version-specific failure |
| Open | revision 9 hard expiry and revision 10 on PG17: the **gate before any 0011 approval** |

## 4. Secrets scan

| Check | Status |
| --- | --- |
| `node scripts/security/scan-secrets.mjs --gitleaks <verified binary>` | **NOT RUN.** Gitleaks is not installed in the AI workspace, and package downloads are disabled |
| Manual pattern search (project reference, keys, connection strings, private paths and e-mail) | done on every patch, no hit. **Not a substitute** (owner) |
| Proposal | the database team runs the maintained scanner on its workstation over the exact candidate refs (§6 step 4) and reports the counts only |

## 5. Remaining security findings

| Id | Severity | Status |
| --- | --- | --- |
| RT01 / R10 | High | **OPEN.** 0012a is an inert draft; 0012b is unauthorized. Must be resolved before production |
| SH1 | Medium | open with RT01 (the `sid`-bound forms are in the 0012a draft) |
| Mailer hard expiry | Medium | fixed in revision 9, **unverified on PG17**: gate for 0011 |
| 0011 precheck G1–G4 | Low–Medium | documented ([`RESET_0011_VALIDATION.md`](RESET_0011_VALIDATION.md) §3) |
| L-1 | Low | fixed in revision 10, **awaiting owner acceptance**. Earlier constraints verified (89 + 31 earlier cases pass) |
| L-1b (new): `GRANT ALL/CREATE ON SCHEMA voxbazaar` accepted by v4 | Low (migration role only; PV allow-lists would catch it) | fixed in revision 10, with negative controls |
| Guard failing on the published branch | process | fixed in revision 10 (unpublished) |
| L1/L2 logging, ENUM, TMP, PG17, PAY1, AUD-01b P1 | as in RISK_REGISTER.md | open |
| HUM | Info | all reviews so far are **AI cross-session reviews** (same model), not independent human verification |

## 6. Recommended safe publication sequence

Every step needs the owner's go. Nothing is pushed until step 6.

1. **Owner reviews this report** and decides the closure of the revision 8 window.
2. **Local candidate branch** on the database team's workstation, not pushed:
   - from the published PR #62 branch, check `git rev-parse "HEAD^{tree}"` = `4dcbb88e…`;
   - apply revision 9, then the handoff documents, then revision 10 (`git am --3way`, `--reset-author`);
   - check the tree after each step: `6b035ebe…`, `47c9739d…`, then the revision 10 tree from `MANIFEST.txt`.
3. **Guard** on the final tree: `node scripts/security/check-sql-proposals.mjs` must print "passed".
4. **Secrets scan** with the maintained scanner and a verified Gitleaks binary. Report counts only; any finding stops publication.
5. **Offline checks** (no database): `bun test test/migration-policy.test.ts` in `apps/api` (144 pass). The executor's offline check, from the materialized copy (`SQL_GUARD_CORRECTION.md` §4): 4 and 5 candidates OK.
6. **Push the three commits together** (fast-forward, never `--force`), after the owner authorizes publication.
   - Do **not** publish revision 9 or the handoff documents alone: the branch would keep failing the guard, and the handoff documents would carry the old "independent review" wording that revision 10 corrects.
   - If the owner wants revision 9 earlier anyway, it changes nothing for the guard (it already fails on revision 8), and revision 10 must follow.
7. Post the PR #62 comment. Add the GitHub evidence links to [`../DEVELOPMENT_TIMELINE.md`](../DEVELOPMENT_TIMELINE.md) in a later documentation-only commit.
8. **PG17.11 run**, only with explicit environment-specific approval ([`PG17_VALIDATION.md`](PG17_VALIDATION.md)). It is required before any 0011 cutover approval.
9. No merge of PR #61 / #62, no manifest promotion, no hosted step.

**Backend and Security teams:**
- No function signature, grant or candidate file that they use changes.
- The backend's documented offline command `apply-candidates.ts --check` needs the materialized copy after revision 10. That is a documentation change only.
