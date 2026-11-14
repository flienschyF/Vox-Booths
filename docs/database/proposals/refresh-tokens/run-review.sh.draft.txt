#!/usr/bin/env bash
# Reproduces today's refresh_tokens privileges (migrations 0001-0007, no proposal applied) on a NEW, EMPTY local
# throwaway cluster. Usage: PGHOST=/tmp PGPORT=55454 VB_DISPOSABLE_TOKEN=$(openssl rand -hex 16) ./run-review.sh
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../../../.." && pwd)"; AUDIT="$ROOT/docs/database/audit"
"$AUDIT/tools/build-local-replica.sh" >/dev/null || exit 2
. "$AUDIT/tools/lib/disposable-guard.sh"
P(){ psql -X -d postgres -v ON_ERROR_STOP=1 -q -U "$@"; }
P vb_app -f "$ROOT/docs/database/proposals/aud-01/tests/00_existing_users.sql"
P supabase_admin -c "CREATE FUNCTION public.vbx_probe_fail(p text) RETURNS text LANGUAGE plpgsql AS \$\$ BEGIN RAISE EXCEPTION 'PROBE FAILED: %', p; END \$\$; GRANT EXECUTE ON FUNCTION public.vbx_probe_fail(text) TO vb_app;"
ok=0
for f in "$HERE"/probes/RT*.sql; do
  h=$(head -1 "$f"); id=$(basename "$f" .sql); kind=$(sed -E 's/.*kind=([a-z]+).*/\1/' <<<"$h")
  exp=$(sed -E 's/.*expect=([a-z]+).*/\1/' <<<"$h"); frag=$(sed -nE 's/.*expect=error \(([^)]*)\).*/\1/p' <<<"$h")
  out=$(P vb_app -f "$f" 2>&1); rc=$?
  if { [ "$exp" = ok ] && [ $rc -eq 0 ] && ! grep -q 'PROBE FAILED' <<<"$out"; } || { [ "$exp" = error ] && [ $rc -ne 0 ] && grep -q -- "$frag" <<<"$out"; }
  then r=REPRODUCED; [ "$kind" = protected ] && r=PROTECTED; else r=UNEXPECTED; ok=1; fi
  detail=$(grep -vE '^(BEGIN|ROLLBACK|INSERT|UPDATE|SELECT [0-9]+)$|^ *$|^-+$|^\(' <<<"$out" | tr -s ' ' | head -3 | paste -sd' ')
  printf '%-10s %s | %s\n    -> %s\n' "$r" "$id" "${h#-- $id | }" "$detail"
done
exit $ok
