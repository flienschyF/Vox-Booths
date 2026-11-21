# 0012a local execution record (historical evidence only)

Owner decision of 2026-11-16 10:01: "The disposable PostgreSQL 16 execution and rollback may be retained as historical local test evidence, subject to verification of the exact target, commands, rollback and cleanup. This is not retroactive authorization for additional migration execution."

This page records what was run. **No SQL has been executed since that decision.** The runs below are not repeated.

## 1. Target

| Item | Value |
| --- | --- |
| Host | the AI agent's isolated Anthropic cloud container (not the database team's workstation; no hosted service) |
| Server | PostgreSQL **16.15** (Ubuntu build), binaries `/usr/lib/postgresql/16/bin` |
| Cluster | created fresh for each run by `initdb -D /tmp/vbauth -U supabase_admin -A trust` |
| Listener | **Unix socket only**: directory `/tmp`, port `55456`, `listen_addresses=''` (no TCP) |
| Enrollment | `docs/database/audit/tools/build-local-replica.sh` writes the marker `voxbazaar-disposable-replica token=<random 32 hex> system=<system identifier>` on database `postgres`. The token came from `openssl rand -hex 16`, a new one for each run |
| Guards that refuse anything else | `disposable-guard.sh` (local socket, non-default port, local superuser, no Supabase schemas, marker); executor `apply-candidates.ts` (refuses TCP, refuses when `DATABASE_URL`, `PGSERVICE` or similar is set, requires the marker bound to the token and the system identifier) |
| Supabase | not contacted. No credential or project reference was present in the container |

## 2. Commands (2026-11-16, UTC+8)

The cluster script (scratch, outside Git; SHA-256 `c5c7e776…a2a`):

```bash
R=/tmp/vbauth; su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D $R stop -m fast"; rm -rf $R; mkdir $R; chown postgres $R
su postgres -c "/usr/lib/postgresql/16/bin/initdb -D $R -U supabase_admin -A trust && /usr/lib/postgresql/16/bin/pg_ctl -D $R -o \"-p 55456 -k /tmp -c listen_addresses=''\" -l $R/log start"
```

| Run | Time (end) | Command (from `docs/database/proposals/auth`) | Result |
| --- | --- | --- | --- |
| 1 | 09:52:50 | `fresh-auth.sh && PGHOST=/tmp PGPORT=55456 VB_DISPOSABLE_TOKEN=$(openssl rand -hex 16) VBX_WRITE_BASELINES=1 ./run-tests-0012a.sh` | all PASS; wrote `baseline-0012a.txt` and `reviewed-functions-0012a.txt` (they were then reviewed: [`privileges/diff-0011-to-0012a.txt`](privileges/diff-0011-to-0012a.txt)) |
| 2 | 09:53:17 | the same, without `VBX_WRITE_BASELINES` | **31 PASS, 0 FAIL**, exit 0 (output SHA-256 `4bac783c…acf5`, reproduced in [`TEST_RESULTS.md`](TEST_RESULTS.md)) |
| 3 | 09:54:00 | `fresh-auth.sh && … ./run-tests.sh` (0008–0011 only; 0012a not involved) | 339 PASS, 0 FAIL (output SHA-256 `743d91ad…4342`) |

Inside each 0012a run, the steps were:
1. Build 0001–0011 through the repository executor (`VBX_CANDIDATES=candidates-0012a-draft.json`).
2. Refused precheck (O-B01).
3. Apply 0012a (O-B02).
4. Tests O-B03 – O-B19.

## 3. Rollback (inside each run)

| Step | Evidence |
| --- | --- |
| Reverse draft `0012a_credential_verifier.down.sql.draft.txt` applied as `vb_owner` in one transaction | O-B20: the schema fingerprint equals the post-0011 fingerprint |
| Privileges and pins after the reverse | PV0011 and SF0011 equal the revision 8/9 allow-list and pins |
| History | O-B21: back to 0011, accounts kept |
| Old sign-in path after the reverse | O-B22 |
| Re-apply and no-op | O-B23, O-B24. The run therefore **ended with 0012a applied** on the throwaway cluster, which was then destroyed (§4) |

## 4. Cleanup (verified)

| Item | When | How |
| --- | --- | --- |
| Run 1 cluster | 09:52:5x | deleted by run 2's `rm -rf /tmp/vbauth` before `initdb` |
| Run 2 cluster (0012a) | 09:53:2x | deleted by run 3's `rm -rf /tmp/vbauth` |
| Run 3 cluster (main suite; system identifier 7708581522695649087) and 16 older disposable data directories from 11–16 Nov (`/tmp/vbaud*`, `/tmp/vbpg*`, `/tmp/vbreview*`, `/tmp/vbrt*` and others; all PostgreSQL 16) | 2026-11-16 ~10:05, after the owner decision | the server had already stopped (the container ends background processes). The directories were removed, and the stale socket files `/tmp/.s.PGSQL.55450*` / `55456*` deleted. Afterwards no `postgres` process was running and no `/tmp/vb*` cluster directory was left |

**Limitation.** The system identifiers of the run 1 and run 2 clusters were not printed at the time. They are proven disposable by the enrollment marker check, which each run passed and which binds token and system identifier, but the values themselves are not recoverable.

## 5. What this is not

- It is not authorization for any further execution (owner, 10:01). The 0012a runner must not be run again without explicit environment-specific approval.
- It is not a test on PostgreSQL 17 ([`handoff/PG17_VALIDATION.md`](handoff/PG17_VALIDATION.md)).
