#!/usr/bin/env bash
# Negative tests for tools/lib/disposable-guard.sh. Needs an ENROLLED replica (PGHOST/PGPORT/VB_DISPOSABLE_TOKEN of it).
# Every case must be refused before any SQL is written. Usage: PGHOST=/tmp PGPORT=55450 VB_DISPOSABLE_TOKEN=... ./test-disposable-guard.sh
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"; ok=0
expect_refusal(){ local label=$1; shift
  out=$(env "$@" bash -c '. "$0"; echo GUARD_PASSED' "$HERE/lib/disposable-guard.sh" 2>&1)
  if grep -q GUARD_PASSED <<<"$out"; then echo "FAIL $label (not refused)"; ok=1; else echo "PASS $label -> ${out#refusing: }" | sed 's/ (disposable target.*//'; fi; }
other=$(printf '%032x' 7)
expect_refusal "G01 remote host"                 PGHOST=db.example.test
expect_refusal "G02 Supabase pooler host"        PGHOST=aws-0-us-east-1.pooler.supabase.com
expect_refusal "G03 default port 5432"           PGPORT=5432
expect_refusal "G04 pooler port 6543"            PGPORT=6543
expect_refusal "G05 PGHOSTADDR redirect"         PGHOSTADDR=10.0.0.1
expect_refusal "G06 PGSERVICE redirect"          PGSERVICE=prod
expect_refusal "G07 DATABASE_URL present"        DATABASE_URL=postgres://x
expect_refusal "G08 no token"                    VB_DISPOSABLE_TOKEN=
expect_refusal "G09 malformed token"             VB_DISPOSABLE_TOKEN=abc
expect_refusal "G10 token of another cluster"    VB_DISPOSABLE_TOKEN=$other
expect_refusal "G11 re-enroll an enrolled cluster" VB_GUARD_MODE=enroll
out=$(bash -c '. "$0"; echo GUARD_PASSED' "$HERE/lib/disposable-guard.sh" 2>&1)
grep -q GUARD_PASSED <<<"$out" && echo "PASS G12 the enrolled cluster with its own token is accepted" || { echo "FAIL G12 $out"; ok=1; }
exit $ok
