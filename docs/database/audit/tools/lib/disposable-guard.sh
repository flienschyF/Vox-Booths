# Sourced by every audit script that writes. Refuses unless the target is provably the throwaway cluster the
# audit tools created. Usage: . lib/disposable-guard.sh            (verify an enrolled cluster)
#                             VB_GUARD_MODE=enroll . lib/disposable-guard.sh   (build-local-replica.sh only)
# Requirements:
#   1. Connection only through PGHOST (a Unix socket directory or loopback name) and an explicit PGPORT that is not
#      5432 or 6543; PGHOSTADDR, PGSERVICE, PGSERVICEFILE, PGOPTIONS and *DATABASE_URL must be unset.
#   2. VB_DISPOSABLE_TOKEN: 32 lowercase hex characters chosen by the operator for this cluster (e.g. openssl rand -hex 16).
#   3. The server answers on a Unix socket or loopback address, the login role is the local bootstrap superuser
#      supabase_admin, and no Supabase platform schema exists (auth, storage, realtime, graphql, vault, ...).
#      "extensions" is not on that list since the migrations PR 0008-0013: migration 0008 requires pgcrypto in a schema of
#      that name, so local replicas create it (apps/api/db/bootstrap/extensions.sql). The other platform schemas and the
#      enrollment marker (token + system identifier) still identify a hosted database.
#   4. Enroll: the cluster must be pristine (only postgres/template databases, only supabase_admin + pg_* roles) and is
#      then marked with a database comment bound to the token and the cluster's system identifier.
#      Verify: that comment must match exactly. A copy of the marker on any other cluster has a different identifier.
vb_guard_fail(){ echo "refusing: $1 (disposable target not verified; nothing was written)" >&2; exit 2; }
for v in PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS DATABASE_URL MIGRATION_DATABASE_URL; do
  [ -n "${!v:-}" ] && vb_guard_fail "$v is set"; done
case "${PGHOST:-}" in /*|localhost|127.0.0.1|::1) ;; *) vb_guard_fail "PGHOST must be a Unix socket directory or loopback";; esac
case "${PGPORT:-}" in ''|5432|6543) vb_guard_fail "set an explicit non-default PGPORT";; esac
[[ "${PGPORT}" =~ ^[0-9]{2,5}$ ]] || vb_guard_fail "PGPORT is not a number"
[[ "${VB_DISPOSABLE_TOKEN:-}" =~ ^[a-f0-9]{32}$ ]] || vb_guard_fail "VB_DISPOSABLE_TOKEN must be 32 lowercase hex characters"
export PGDATABASE=postgres
vb_guard_q(){ psql -X -At -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -c "$1" 2>/dev/null; }
vb_guard_facts=$(vb_guard_q "SELECT coalesce(host(inet_server_addr()),'socket') || '|' || r.rolsuper || '|' || (SELECT count(*) FROM pg_namespace
    WHERE nspname IN ('auth','storage','realtime','graphql','graphql_public','vault','pgbouncer','supabase_migrations','supabase_functions'))
    || '|' || (SELECT system_identifier FROM pg_control_system()) || '|' || coalesce(shobj_description(d.oid,'pg_database'),'')
  FROM pg_roles r, pg_database d WHERE r.rolname = current_user AND current_user = 'supabase_admin' AND d.datname = 'postgres'") ||
  vb_guard_fail "cannot connect as the local bootstrap superuser supabase_admin"
IFS='|' read -r vb_addr vb_super vb_platform vb_sysid vb_marker <<<"$vb_guard_facts"
case "$vb_addr" in socket|127.0.0.1|::1) ;; *) vb_guard_fail "server address $vb_addr is not local";; esac
[ "$vb_super" = true ] || vb_guard_fail "supabase_admin is not the local superuser"
[ "$vb_platform" = 0 ] || vb_guard_fail "Supabase platform schemas exist; this is not a throwaway replica"
[[ "$vb_sysid" =~ ^[0-9]{10,20}$ ]] || vb_guard_fail "cluster identity unreadable"
vb_expected="voxbazaar-disposable-replica token=${VB_DISPOSABLE_TOKEN} system=${vb_sysid}"
if [ "${VB_GUARD_MODE:-verify}" = enroll ]; then
  case "$vb_marker" in ""|"default administrative connection database") ;; *) vb_guard_fail "cluster is already enrolled or not pristine; use a new empty cluster";; esac
  vb_pristine=$(vb_guard_q "SELECT (SELECT count(*) FROM pg_database WHERE datname NOT IN ('postgres','template0','template1'))
    + (SELECT count(*) FROM pg_roles WHERE rolname <> 'supabase_admin' AND rolname !~ '^pg_')") || vb_guard_fail "cannot inspect cluster"
  [ "$vb_pristine" = 0 ] || vb_guard_fail "cluster has extra databases or roles; use a new empty cluster"
  vb_guard_q "COMMENT ON DATABASE postgres IS '$vb_expected'" >/dev/null || vb_guard_fail "cannot write the enrollment marker"
else
  [ "$vb_marker" = "$vb_expected" ] || vb_guard_fail "enrollment marker missing or for another token/cluster"
fi
unset vb_guard_facts vb_addr vb_super vb_platform vb_marker vb_pristine
