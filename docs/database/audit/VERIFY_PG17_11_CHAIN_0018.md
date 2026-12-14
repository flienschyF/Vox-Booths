# Local verification of the 0001–0018 chain on PostgreSQL 17.11

Run on `dev` at `9f4bbbc`, on a disposable local cluster only (no hosted connection). The server runs from the
Docker image `postgres:17.11` (`VBX_PG_IMAGE`); clients are the host's psql 16 and bun.

Server line (all three scripts):

```
server :: PostgreSQL 17.11 (Debian 17.11-1.pgdg13+2) on x86_64-pc-linux-gnu, compiled by gcc (Debian 14.2.0-19) 14.2.0, 64-bit
```

| Script | Built to | Result |
| --- | --- | --- |
| `verify-bazaar-day.sh` | 0018 (continues past 0016) | 60 integration checks PASS, 0 FAIL; **script exit 1** at step 4, see below |
| `verify-bazaar-day-api.sh` | 0016 | 36 passed, 0 failed |
| `verify-follows.sh` | 0018 | 32 passed, 0 failed (includes seller dashboard checklist, shop days off, Bazaar Days on the booth) |

## Failure in `verify-bazaar-day.sh` (harness, not schema)

Step 4 reverses 0016 and reported `FAIL 0016 reverse was not refused: ... 0016 is not the latest applied migration`.
The script was written when the chain ended at 0016. Its `build-local-replica.sh --continue` now also applies 0017 and
0018, so the 0016 reverse script correctly refuses. Steps 5 and 6 (re-apply, fingerprint) did not run.
Tracked in issue #149; not fixed here, as requested.

## Changes in this PR

`verify-bazaar-day-api.sh` and `verify-follows.sh` gain the same `VBX_PG_IMAGE` Docker server mode as
`verify-bazaar-day.sh`, and print a `server ::` version line once the server is up.
