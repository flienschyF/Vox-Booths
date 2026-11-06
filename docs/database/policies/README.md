# Database trust policies

## `dev-admin-temp-acceptance.json`: development-only ADMIN/TEMP acceptance

**Status: APPROVED for development only** by the owner `flienschyF` at 2026-11-06T13:44:00Z, expiring 2026-12-06T13:44:00Z. Effective only once the activation PR is merged on `main`. The approval lets `apps/api/db/apply-hosted.ts` pass its trust-policy gate for the pinned development project; every hosted step still needs its own approval. Conditions, residual risks and the four-field edit are in [ACTIVATION.md](ACTIVATION.md); operating rules and the vendor authorization checklist are in [DEV_ACTIVATION_SECURITY.md](DEV_ACTIVATION_SECURITY.md).

**Why the record exists.** Two Supabase behaviours conflict with the strict local migration policy:

- **TEMP from PUBLIC.** Supabase's managed services need PUBLIC `CONNECT` and `TEMPORARY` on the `postgres` database, so `vb_app` inherits `TEMPORARY`. The local policy forbids runtime TEMP. Supabase says not to revoke the PUBLIC grant.
- **Creator ADMIN.** In PostgreSQL 16 and later, when `postgres` creates `vb_owner`, `vb_migrator` and `vb_app` during bootstrap, the bootstrap superuser (`supabase_admin`) records an ADMIN membership for `postgres` on each role. `postgres` cannot remove these grants, so anyone holding the `postgres` password can later grant itself owner access.

**What approval would accept, and nothing more.** The hosted executor checks the live catalog against this exact shape and refuses on any difference:

- `vb_app` has TEMP **only** through PUBLIC: PUBLIC holds `TEMPORARY` on the database, and `vb_app` has no direct TEMP grant.
- The memberships involving `vb_*` roles are exactly:
  - `postgres` has ADMIN on each of `vb_owner`, `vb_migrator` and `vb_app`, granted by `supabase_admin`, with SET and INHERIT off;
  - `vb_migrator` is a member of `vb_owner`, granted by `postgres`, with SET on and ADMIN and INHERIT off.
- Every other local check still applies: `vb_app` has no role membership, owner access, schema or database CREATE, or other DDL path.

**Conditions of any approval:**

- The dedicated **development** project `voxbazaar-development-us-east-1` only. The project reference is bound by SHA-256, and production is excluded.
- The `postgres` credential is used only for bootstrap and read-only inspection, and is stored privately.
- An approval lasts at most **90 days**.

**How to activate it.** Activation needs the owner's explicit, separate approval through its own pull request. That PR sets `status` to `"APPROVED"` and fills in `approvedBy`, `approvedAt` and `expiresAt` as UTC ISO timestamps, at most 90 days apart. No command-line flag or environment variable can substitute for this record.

Production needs a dedicated bootstrap operator, or provider-side removal of the creator grant, plus a fresh review.
