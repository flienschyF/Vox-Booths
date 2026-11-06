# Development ADMIN/TEMP activation: security notes and checklist

Applies to the approval recorded in [`dev-admin-temp-acceptance.json`](dev-admin-temp-acceptance.json) and explained in [ACTIVATION.md](ACTIVATION.md).

| Item | Value |
| --- | --- |
| Approver | `flienschyF` (project owner) |
| Approved at | 2026-11-06T13:44:00Z |
| Expires at | 2026-12-06T13:44:00Z (30 days; the executor refuses on its own afterwards) |
| Scope | Development only: `voxbazaar-development-us-east-1`, bound by the committed SHA-256 of its reference |
| Production | Excluded. This approval can never be reused for production. |

Activation only lets `apps/api/db/apply-hosted.ts` pass its trust-policy gate. It does **not** authorize SSL enforcement, preflight #2, bootstrap, passwords, digest approval, migration, seeding or deployment. Each of those still needs its own owner approval, in the order listed in [SUPABASE_HOSTED_COMPATIBILITY.md](../../SUPABASE_HOSTED_COMPATIBILITY.md).

## Accepted risks and mitigations

| Risk | What it means | Mitigation while this approval is active |
| --- | --- | --- |
| **Administrator access (creator ADMIN)** | `postgres` keeps ADMIN on `vb_owner`, `vb_migrator` and `vb_app`. Anyone with the `postgres` password can grant itself `vb_owner` and control all `voxbazaar` data and DDL. | `postgres` is used only for bootstrap and read-only inspection. Its password stays in the owner's private folder outside Git and is never pasted into chats, issues, PRs, logs or terminals that are recorded. The executor accepts only the exact four-row membership shape and refuses anything else. |
| **Inherited TEMP** | `vb_app` can create temporary tables because PUBLIC holds `TEMPORARY` on the database. | Accepted only when it comes from PUBLIC; a direct TEMP grant to `vb_app` is refused. `pg_temp` stays last in `search_path`, so temporary tables cannot shadow application tables. Provider grants are not revoked. |
| **No database RLS** | Tenant isolation is enforced only by the API. A leaked `vb_app` credential, or one missing check in a handler, exposes every tenant's rows within `vb_app`'s grants. | The `vb_app` credential lives only in server-side configuration. Only synthetic or test data is stored during development. The vendor authorization checklist below must be complete before any real user data. |
| **Approval is a file** | Anyone with local write access could edit the record. | It is valid only as an owner-approved change merged on `main`. Run the executor only from a clean checkout of `main`. Tests pin the exact approver, dates, project hash, roles and accepted conditions. |
| **Supabase may change** | Provider role handling could produce a different membership shape. | The executor refuses on any difference; the policy is then reviewed again. |

## Operating rules during the approval window

- [ ] Data API stays **disabled**; `voxbazaar` is never added to exposed schemas.
- [ ] All connections use the Session pooler with TLS `verify-full` and the project's CA file; `sslmode=disable` must be refused once SSL enforcement is on.
- [ ] `vb_app` keeps least privilege: no role memberships, no schema or database CREATE, no TRUNCATE/REFERENCES/TRIGGER, no MAINTAIN, no write access to migration history, audit or refund rows.
- [ ] `vb_migrator` is used only by the migration tooling, never by the API.
- [ ] `pg_net` and `pg_cron` stay uninstalled; preflight #2 must confirm this again.
- [ ] No credentials, connection strings, plain project reference or CA contents in Git, logs, PR descriptions or screenshots.
- [ ] Only synthetic or test data. No real buyers, sellers, addresses or payments.
- [ ] Never touch the legacy Ohio project.

## Vendor-level authorization checklist (before any real user data or production)

The API is the only tenant boundary, so every item below must be verified and covered by tests.

**Seller scope**
- [ ] Every `/api/seller/*` handler calls `requireSeller(ctx, access)` and uses the returned `shop.id`. A `shopId` from the body, query or path is never trusted for seller-owned data.
- [ ] Every read, update and delete on shop-owned rows (`products`, `vendor_orders`, `reviews` replies, `threads`, `payout_accounts`, `verifications`, media) filters on that `shop.id` in the same SQL statement, for example `where id = $1 and shop_id = $2`, not by loading by `id` and checking afterwards.
- [ ] A seller sees only their own `vendor_orders` within a multi-vendor order, never other vendors' items, totals or payouts.
- [ ] Staff permissions (`staffRole`) are checked per action (`listings`, `fulfillment`, `payouts`, `shop`), including for the shop owner's invited staff.
- [ ] Not-found and not-yours return the same response, so IDs cannot be probed across shops.

**Buyer and public scope**
- [ ] Buyers can read only their own orders (`canSeeOrder`) and review only items they bought.
- [ ] Public shop and product endpoints return only approved shops and published products, and only city and state, never a seller's home address or private contact details.

**Admin scope**
- [ ] Every `/api/admin/*` handler requires an admin/staff role, and state-changing admin actions are recorded in history or audit rows.

**Money and side effects**
- [ ] Prices, fees, tax, refunds and transfers are calculated only on the backend in integer cents, with the shop taken from the authenticated context.
- [ ] Stripe webhooks are signature-verified and idempotent; transfers and refunds are tied to the correct `vendor_order` and shop.

**Tests and review**
- [ ] For each seller route, a negative test proves seller A cannot read, change or delete seller B's data (IDOR), and that staff without the matching permission are refused.
- [ ] An independent review of all handlers against this list is completed and recorded.
- [ ] Before production: a separate review decides whether to add defense in depth in the database (for example RLS or per-shop database context), a dedicated bootstrap operator without the creator ADMIN grant, and credential rotation.
