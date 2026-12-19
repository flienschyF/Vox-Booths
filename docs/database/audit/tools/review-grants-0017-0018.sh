#!/usr/bin/env bash
# Post-hoc grants review of 0017 and 0018 on a DISPOSABLE local cluster (server from a Docker image). Reads the real ACLs from
# the catalog after building 0001-0018 and checks them against what the migrations are meant to grant. No hosted credentials.
#   VBX_PG_IMAGE=postgres:17.11 PGBIN=/usr/lib/postgresql/16/bin bash docs/database/audit/tools/review-grants-0017-0018.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"; B=${PGBIN:-/usr/lib/postgresql/16/bin}
: "${VBX_PG_IMAGE:?set VBX_PG_IMAGE, e.g. postgres:17.11}"
for v in DATABASE_URL MIGRATION_DATABASE_URL PGHOST PGPORT PGSERVICE PGPASSWORD; do [ -n "${!v:-}" ] && { echo "refusing: $v is set"; exit 2; }; done
D=$(mktemp -d); PORT=$((57000 + RANDOM % 1000)); TOK=$(openssl rand -hex 16); CN="vbx-grants-review-$$"
cleanup(){ docker rm -f "$CN" >/dev/null 2>&1 || true; rm -rf "$D"; }
trap cleanup EXIT
chmod 777 "$D"
docker run -d --name "$CN" --network host --user postgres -v "$D:$D" --entrypoint bash "$VBX_PG_IMAGE" -c "set -e
  P=\$(dirname \$(ls /usr/lib/postgresql/*/bin/postgres | tail -1))
  \$P/initdb -D $D/pg -U supabase_admin -A trust >/dev/null
  exec \$P/postgres -D $D/pg -p $PORT -k $D -c listen_addresses= -c cluster_name=vbx-grants-review" >/dev/null
for _ in $(seq 1 60); do "$B/pg_isready" -q -h "$D" -p "$PORT" && break; sleep 1; done
"$B/pg_isready" -q -h "$D" -p "$PORT" || { echo "server container did not start"; docker logs "$CN" 2>&1 | tail -20; exit 1; }
E=(env PATH="$B:$PATH" PGHOST="$D" PGPORT=$PORT VB_DISPOSABLE_TOKEN=$TOK)
Q(){ "${E[@]}" psql -X -At -v ON_ERROR_STOP=1 -U supabase_admin -d postgres "$@"; }
Q -c "select 'server :: ' || version()"
echo "commit $(git -C "$ROOT" rev-parse HEAD 2>/dev/null || echo unknown)"
"${E[@]}" bash "$ROOT/docs/database/audit/tools/build-local-replica.sh" | tail -2
FAILS=0
chk(){ # name, query returning the actual value, expected value
  local got; got=$(Q -c "$2")
  if [ "$got" = "$3" ]; then echo "PASS $1"; else echo "FAIL $1 :: got [$got] expected [$3]"; FAILS=$((FAILS+1)); fi
}
# Grantee name for an ACL item (0 = PUBLIC).
G="case a.grantee when 0 then 'PUBLIC' else a.grantee::regrole::text end"
COLACL(){ echo "select coalesce(string_agg(g || ':' || p, ',' order by g, p), '-') from (select $G as g, a.privilege_type as p
  from pg_attribute t, aclexplode(t.attacl) a where t.attrelid = 'voxbazaar.$1'::regclass and t.attname = '$2' and t.attacl is not null) s"; }
TBLACL(){ echo "select coalesce(string_agg(g || ':' || p, ',' order by g, p), '-') from (select $G as g, a.privilege_type as p
  from pg_class c, aclexplode(c.relacl) a where c.oid = 'voxbazaar.$1'::regclass) s where g not in ('vb_owner')"; }
echo "== 0017: shops.store_hours"
chk "store_hours column ACL is exactly vb_app UPDATE" "$(COLACL shops store_hours)" "vb_app:UPDATE"
chk "no other shops column was granted to vb_app by 0017 beyond store_hours UPDATE (columns where vb_app holds UPDATE)" \
  "select string_agg(t.attname, ',' order by t.attname) from pg_attribute t, aclexplode(t.attacl) a where t.attrelid = 'voxbazaar.shops'::regclass and a.grantee = 'vb_app'::regrole and a.privilege_type = 'UPDATE' and t.attname = 'store_hours'" "store_hours"
chk "vb_app has no table-level INSERT, UPDATE or DELETE on shops" \
  "select count(*) from pg_class c, aclexplode(c.relacl) a where c.oid = 'voxbazaar.shops'::regclass and a.grantee = 'vb_app'::regrole and a.privilege_type in ('INSERT','UPDATE','DELETE')" "0"
echo "== 0018: shop_follows and bazaar_reminders"
chk "shop_follows table ACL: vb_app SELECT and DELETE only" "$(TBLACL shop_follows)" "vb_app:DELETE,vb_app:SELECT"
chk "bazaar_reminders table ACL: vb_app SELECT and DELETE only" "$(TBLACL bazaar_reminders)" "vb_app:DELETE,vb_app:SELECT"
for c in user_id shop_id created_at; do
  case $c in created_at) exp="-";; *) exp="vb_app:INSERT";; esac
  chk "shop_follows.$c column ACL" "$(COLACL shop_follows $c)" "$exp"
done
for c in user_id event_id created_at day_before_sent_at starting_sent_at; do
  case $c in user_id|event_id) exp="vb_app:INSERT";; day_before_sent_at|starting_sent_at) exp="vb_app:UPDATE";; *) exp="-";; esac
  chk "bazaar_reminders.$c column ACL" "$(COLACL bazaar_reminders $c)" "$exp"
done
echo "== no access for anon, authenticated, PUBLIC or vb_mailer on any object of 0017 or 0018"
chk "table and column ACLs of the three objects name no such grantee" "select count(*) from (
    select a.grantee g from pg_class c, aclexplode(c.relacl) a where c.oid in ('voxbazaar.shop_follows'::regclass, 'voxbazaar.bazaar_reminders'::regclass)
    union all select a.grantee from pg_attribute t, aclexplode(t.attacl) a where t.attrelid in ('voxbazaar.shop_follows'::regclass, 'voxbazaar.bazaar_reminders'::regclass) and t.attacl is not null
    union all select a.grantee from pg_attribute t, aclexplode(t.attacl) a where t.attrelid = 'voxbazaar.shops'::regclass and t.attname = 'store_hours' and t.attacl is not null) s
  where g = 0 or g in (select oid from pg_roles where rolname in ('anon','authenticated','vb_mailer'))" "0"
chk "no policy and no RLS on the two new tables (as with the other member-owned tables of 0001)" \
  "select count(*) from pg_class c where c.oid in ('voxbazaar.shop_follows'::regclass, 'voxbazaar.bazaar_reminders'::regclass) and (c.relrowsecurity or exists (select 1 from pg_policy where polrelid = c.oid))" "0"
if grep -qiE 'create( or replace)? function' "$ROOT/apps/api/db/migrations/0017_shop_store_hours.sql" "$ROOT/apps/api/db/migrations/0018_follows_and_reminders.sql"; then echo "FAIL 0017/0018 define a function"; FAILS=$((FAILS+1)); else echo "PASS neither 0017 nor 0018 defines a function (no EXECUTE to grant)"; fi
echo "== owner of the new tables"
chk "owner is vb_owner" "select string_agg(distinct pg_get_userbyid(relowner), ',') from pg_class where oid in ('voxbazaar.shop_follows'::regclass, 'voxbazaar.bazaar_reminders'::regclass)" "vb_owner"
[ $FAILS = 0 ] && echo "RESULT PASS" || { echo "RESULT FAIL ($FAILS)"; exit 1; }
