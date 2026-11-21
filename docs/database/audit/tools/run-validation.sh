#!/usr/bin/env bash
# Runs docs/database/audit/validation/*.sql against a DISPOSABLE local PostgreSQL and checks each expected outcome.
# Usage: PGHOST=/tmp PGPORT=55450 VB_DISPOSABLE_TOKEN=<token used by build-local-replica.sh> ./run-validation.sh
# Refuses unless the target is the enrolled throwaway cluster (tools/lib/disposable-guard.sh). Never point it at Supabase.
set -u
. "$(cd "$(dirname "$0")" && pwd)/lib/disposable-guard.sh"
D="$(cd "$(dirname "$0")/../validation" && pwd)"
pass=0; fail=0
echo "# VoxBazaar DB validation run $(date -u +%FT%TZ) server=$(psql -X -At -U vb_app -c 'show server_version')"
for f in "$D"/[A-Z][0-9][0-9].sql; do
  h=$(head -1 "$f"); id=$(basename "$f" .sql)
  role=$(sed -E 's/.*role=([a-z_]+).*/\1/' <<<"$h"); exp=$(sed -E 's/.*expect=([a-z]+).*/\1/' <<<"$h")
  frag=$(sed -nE 's/.*expect=error \(([^)]*)\).*/\1/p' <<<"$h")
  out=$(psql -X -U "$role" -v ON_ERROR_STOP=1 -q -f "$f" 2>&1); rc=$?
  if [ "$exp" = ok ] && [ $rc -eq 0 ]; then r=PASS
  elif [ "$exp" = error ] && [ $rc -ne 0 ] && grep -q -- "$frag" <<<"$out"; then r=PASS
  else r=FAIL; fi
  [ $r = PASS ] && pass=$((pass+1)) || fail=$((fail+1))
  msg=$(grep -m1 -E 'ERROR' <<<"$out" | sed -E 's/^psql:[^E]*//')
  printf '%s %s | %s\n    -> %s\n' "$r" "$id" "${h#-- $id | }" "${msg:-committed/rolled back without error}"
done
echo "# total=$((pass+fail)) pass=$pass fail=$fail"
[ $fail -eq 0 ]
