# Development-only ADMIN/TEMP trust policy: activation

**Status: APPROVED by the project owner, effective only once merged to `main`.**

| | |
| --- | --- |
| Approver | `flienschyF` (GitHub), the only login the validator accepts |
| Approved at | `2026-12-10T15:30:00Z` (renewal; first approval 2026-11-06T13:47:30Z, expired 2026-12-06T13:47:30Z) |
| Expires at | `2027-01-14T15:30:00Z` (35 days: rollout 2027-01-07 + 7 days) |
| Scope | Development project `voxbazaar-development-us-east-1` only; never production |

The 30-day window counts from the approval time above, not from the merge. If this change merges later, fewer days remain. After expiry, `apps/api/db/apply-hosted.ts` refuses again on its own.

**What the approval does not authorize.** It does not run anything and is not permission for any hosted step. SSL enforcement, preflight #2, bootstrap, passwords, digest approval, the apply and verification each still need the owner's separate approval, as listed in `docs/SUPABASE_HOSTED_COMPATIBILITY.md`.

## What the activation accepts

Activation applies only to the dedicated development project **`voxbazaar-development-us-east-1`**. The project reference is bound by its SHA-256 (`7762fd6c…596b`), the region is us-east-1, and the connection is the Session pooler. Production is excluded: `scope: "development"` and `productionExcluded: true` cannot change.

The executor checks the live database against these two conditions and refuses on any difference. The operator role (`postgres`) and bootstrap superuser (`supabase_admin`) are the ones the read-only preflight observed. They are pinned in `hosted-trust-policy.ts`, so an approval record can't substitute different roles.

| Condition | Exactly what is accepted | Why it can't be avoided |
| --- | --- | --- |
| **PUBLIC TEMP inheritance** | `vb_app` can create temporary tables **only** because PUBLIC holds `TEMPORARY` on the `postgres` database. A direct TEMP grant to `vb_app` is refused. | Supabase's managed services depend on PUBLIC `CONNECT` and `TEMPORARY`; Supabase advises against revoking them. `NOINHERIT` can't remove a PUBLIC grant. |
| **Creator ADMIN memberships** | The memberships involving `vb_*` roles are exactly these four rows: `postgres` holds ADMIN on each of `vb_owner`, `vb_migrator` and `vb_app` (granted by `supabase_admin`, with SET and INHERIT off), and `vb_migrator` is a member of `vb_owner` (granted by `postgres`, with SET on and ADMIN and INHERIT off). Any other row is refused. | In PostgreSQL 16 and later, when `postgres` creates a role, the bootstrap superuser (`supabase_admin`) records an ADMIN membership for `postgres` on it. `postgres` can't revoke that grant. |

Every other local check still applies:
- `vb_app` has no role memberships, no owner or migrator access, and no schema or database CREATE;
- `vb_migrator` must be a member of `vb_owner`;
- `vb_app` can't modify history, audit or refund rows.

## Residual risks the approver accepts

1. **Owner takeover through `postgres`.** Anyone holding the `postgres` password can use the creator ADMIN grant to give itself `vb_owner`, and through it control all `voxbazaar` data and DDL. Mitigation: use `postgres` only for bootstrap and read-only inspection, keep its password only in the private folder outside Git, and don't share it.
2. **Temporary objects from `vb_app`.** A compromised runtime credential could create temporary tables and use temporary disk space. `pg_temp` stays last in `search_path`, so temporary tables can't shadow application tables, but this is not a quota.
3. **One application role, no RLS.** Tenant isolation relies on API-side authorization. A leaked `vb_app` credential exposes every tenant's rows within that role's grants.
4. **Supabase may change.** If Supabase changes its role setup (for example `createrole_self_grant`), the membership shape will differ. The executor then refuses rather than accepting the change, and the policy must be reviewed again.
5. **The approval is a reviewed repository file, not a signature.** Someone with local write access to a checkout could edit it. Approval is only valid as an owner-approved, merged change on `main`, and the executor should only be run from a clean checkout of `main`.

The policy is never valid for production. Production needs a dedicated bootstrap operator, or Supabase-side removal of the creator grant, plus a new review.

## Activation edit (to be made only after explicit owner approval)

Activation changes exactly four fields in `dev-admin-temp-acceptance.json`. Nothing else may change; a test enforces this.

| Field | Now | On activation |
| --- | --- | --- |
| `status` | `"NOT_APPROVED"` | `"APPROVED"` |
| `approvedBy` | `null` | the approver's GitHub login, entered by or on the explicit instruction of the owner |
| `approvedAt` | `null` | approval time in UTC, for example `"2026-11-07T09:00:00Z"`, and not in the future |
| `expiresAt` | `null` | at most 90 days after `approvedAt`; **30 days is recommended**, covering SSL enforcement, bootstrap, migration and verification |

Updating the `notes` text to record the approval is optional.

**Expiry.** After `expiresAt` passes, the executor refuses again on its own. Re-approval means a new owner-approved change with new dates.

**Revoking early.** Set `status` back to `"NOT_APPROVED"` in an owner-approved PR.

## Owner checklist before approving activation

- [ ] I accept the two conditions and the five residual risks above, for the development project only.
- [ ] The `postgres` password is stored only in the private folder outside Git, and is used only for bootstrap and read-only inspection.
- [ ] Data API stays disabled, and `voxbazaar` will never be an exposed schema.
- [ ] I choose the approver login, the approval time and an expiry of at most 90 days (30 days recommended).
- [ ] I understand activation is not permission to run anything hosted. SSL enforcement, preflight #2, bootstrap, passwords, digest approval and the apply each still need their own approval, as listed in `docs/SUPABASE_HOSTED_COMPATIBILITY.md`.
