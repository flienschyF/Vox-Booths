#!/usr/bin/env bash
# Option B spike, both halves: (1) the API side in Bun (option-b-spike.ts); (2) the database side on an ENROLLED local
# replica: split today's PHC strings in SQL (parameters + salt stay readable, digest becomes SHA-256 verifier) and check
# the verifier equals SHA-256 of the digest the API recomputed. Usage (local only):
#   PGHOST=/tmp PGPORT=55450 VB_DISPOSABLE_TOKEN=<token of an enrolled replica> ./run-spike.sh
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../../../../.." && pwd)"
. "$ROOT/docs/database/audit/tools/lib/disposable-guard.sh"
OUT=$(mktemp); bun "$HERE/option-b-spike.ts" "$OUT" || exit 1
ok=0; n=0
while IFS='|' read -r phc expected; do
  n=$((n+1))
  got=$(psql -X -At -d postgres -U supabase_admin -v phc="$phc" <<'SQL'
SELECT (regexp_match(:'phc', '^(\$argon2id\$v=19\$m=[0-9]+,t=[0-9]+,p=[0-9]+\$[A-Za-z0-9+/]+\$)') )[1] || '|' ||
       encode(sha256(decode(rpad(m[1], (length(m[1]) + 3) / 4 * 4, '='), 'base64')), 'hex')
  FROM (SELECT regexp_match(:'phc', '\$([A-Za-z0-9+/]+)$') AS m) x;
SQL
)
  public=${got%%|*}; verifier=${got##*|}
  [ "$verifier" = "$expected" ] && [ "${phc#"$public"}" != "$phc" ] && ok=$((ok+1)) || echo "MISMATCH $phc"
done < "$OUT"; rm -f "$OUT"
echo "SQL split: $ok/$n PHC strings -> readable '\$argon2id\$v=19\$m=..,t=..,p=..\$<salt>\$' + verifier equal to SHA-256(API digest)"
[ "$ok" = "$n" ]
