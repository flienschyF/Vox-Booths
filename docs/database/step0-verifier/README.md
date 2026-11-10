# Step 0.1 offline evidence verifier

Confirms, **without contacting Supabase**, that the private artifacts from the 2026-11-09 Supabase Development migration run agree with the reviewed code:

- **Digest:** the private `target-review.json`, combined with the migration manifest at commit `de52f03605f92d9d5edd7b09cb2e4ab2e2af1ab4`, reproduces the review digest `61102af01211cfcaa15f45fa1fc6a8b28c80567789a5d1323eeaa2e747d748a5`.
- **Executor evidence:** the original evidence file written by `apply-hosted` reports exactly what was reviewed.
- **Package copy:** the copy in the post-migration evidence ZIP (`apply-hosted-evidence.json`) is identical to that original.

## What it does and doesn't do

- **Offline only:** no network, database, environment variables or `.env` files.
- **No code from these files:** it executes only the digest code from a fresh export of commit `de52f03`, and first checks each file it uses against the commit's exact SHA-256.
- **Allowlisted output only:** file hashes, JSON key **names**, pass/fail flags and the **names** of differing fields.
- **It never prints:** the plain project reference, any file's contents, passwords, tokens or URLs. The output is safe to share with the auditor.
- **It changes nothing:** it doesn't read, copy or modify anything else.

## Requirements (Windows)

- Git, and a clone of `flienschyF/VoxBazaar` that contains commit `de52f03`.
- Bun 1.4.4 or later (`bun --version`).
- PowerShell. The commands below assume the package folder is `C:\step0` and the clone is `C:\PROJECT VBAZAAR\voxbazaar`; adjust both.

## Commands

```powershell
$pkg  = 'C:\step0'                         # this folder: verify-step0.ts, fixtures\, README.md
$repo = 'C:\PROJECT VBAZAAR\voxbazaar'     # any clone containing de52f03
$work = Join-Path $env:TEMP ('step0-' + [guid]::NewGuid())
New-Item -ItemType Directory $work | Out-Null

# 1. Export the pinned code. core.autocrlf=false keeps the bytes exact.
git -C $repo -c core.autocrlf=false archive --format=zip -o "$work\base.zip" de52f03605f92d9d5edd7b09cb2e4ab2e2af1ab4 apps/api/db apps/api/src/lib/database-config.ts docs/database/policies
Expand-Archive -LiteralPath "$work\base.zip" -DestinationPath "$work\base"

# 2. Self-test with the synthetic fixtures (no private data). Must print "SELF-TEST PASS" and exit 0.
bun --no-env-file "$pkg\verify-step0.ts" --base "$work\base" --self-test
"exit code: $LASTEXITCODE"

# 3. Real check with the PRIVATE files. Keep them outside Git. Paths are examples.
bun --no-env-file "$pkg\verify-step0.ts" --base "$work\base" `
    --target-review     'C:\private\target-review.json' `
    --executor-evidence 'C:\private\apply-evidence-YYYYMMDD-HHMMSS.json' `
    --package-evidence  'C:\private\voxbazaar-post-migration-evidence\apply-hosted-evidence.json' > step0-result.json
"exit code: $LASTEXITCODE"

# 4. Clean up the temporary export.
Remove-Item -Recurse -Force $work
```

Share `step0-result.json` and the exit code with the auditor. Never share the input files themselves.

## Exit codes

| Code | Meaning |
|---|---|
| `0` | **PASS:** every check passed (self-test: all four scenarios behaved as expected) |
| `1` | **FAIL:** at least one check failed; see `failedChecks` |
| `2` | Usage or input error: missing or unknown argument, unreadable file, not JSON, larger than 64 KB |
| `3` | The pinned export failed integrity. A file isn't the exact `de52f03` blob, or a migration doesn't match the manifest. Re-export with step 1. |

## The real check: what PASS means

`status` is `PASS` only when **all** of these `checks` are `true`:

| Check | Meaning |
|---|---|
| `targetReview.matchesPin` | The private target-review file passes the committed identity pin: project name, SHA-256 of the reference, region, pooler host, database and schema |
| `digest.matchesExpected` | The digest recomputed by the pinned code equals `61102af0…d748a5` |
| `executor.format`, `.result`, `.projectName`, `.projectRefSha256`, `.reviewDigest`, `.serverVersionNum`, `.historyMatchesManifest`, `.exitCode` | The executor evidence reports `APPLIED`, the pinned project and its hash, the reviewed digest, PostgreSQL 17.11 (`170011`), `historyMatchesManifest: true` and `exitCode: 0` |
| `executor.trustPolicyExpiresAt` | Equals the `expiresAt` in the pinned trust-policy file (`2026-12-06T13:47:30Z`) |
| `executor.migrationsApplied` | Exactly 0001–0007, in manifest order |
| `executor.observedAtInApplyWindow` | `observedAt` falls between 2026-11-09 13:54:31Z and 14:00:00Z |
| `executor.exactKeySet` | No missing or extra fields in the executor evidence |
| `packageCopy.identicalToExecutorEvidence` | The ZIP copy equals the original, field by field (`differingFields` is empty) |

**Example PASS output (shape):**
```json
{
  "tool": "voxbazaar-step0-verifier", "version": 1, "mode": "real", "pinnedCommit": "de52f036…",
  "base": { "verified": true, "files": { "...": true }, "migrations": ["0001:357dbe96d9fd", "…"] },
  "targetReview": { "fileSha256": "…", "keys": ["database","dedicatedProject","environment","format","projectName","projectRef","region","schema","sessionPoolerHostname"], "hasDirectHostname": false },
  "digest": { "expected": "61102af0…d748a5", "recomputed": "61102af0…d748a5" },
  "executorEvidence": { "fileSha256": "…", "unexpectedKeys": [], "missingKeys": [] },
  "packageCopy": { "fileSha256": "…", "differingFields": [] },
  "checks": { "targetReview.matchesPin": true, "digest.matchesExpected": true, "…": true },
  "failedChecks": [], "status": "PASS"
}
```

## Interpreting a FAIL

| Failed check | Likely cause | What to do |
|---|---|---|
| `targetReview.matchesPin` | Wrong file, a different project, edited fields, or extra keys | Use the exact file given to `apply-hosted`. Don't edit it. |
| `digest.matchesExpected` only | The target review differs from the one used at plan time, for example a `directHostname` added or removed | Find the original file. **Don't** re-plan or re-run anything. |
| `executor.*` | Wrong or edited evidence file, or a different run | Provide the file exactly as `apply-hosted` wrote it |
| `packageCopy.identicalToExecutorEvidence` | The ZIP copy was edited or came from another run | Report the `differingFields` list to the auditor |

**Any FAIL is reported, never fixed by editing inputs.** Nothing here authorizes a database connection, re-running a migration or any hosted action.

## Self-test scenarios (synthetic data only)

| Scenario | Expected |
|---|---|
| S1: consistent synthetic artifacts (synthetic pin and digest) | PASS |
| S2: executor evidence with a different project hash | FAIL on `executor.projectRefSha256` and the package comparison |
| S3: package copy with an altered digest field | FAIL on `packageCopy.identicalToExecutorEvidence` |
| S4: the synthetic target against the **committed** pin | FAIL on `targetReview.matchesPin` and `digest.matchesExpected` |

The fixtures use the made-up reference `syntheticselftest000`, which is not a real project. The real reference never appears in this package.
