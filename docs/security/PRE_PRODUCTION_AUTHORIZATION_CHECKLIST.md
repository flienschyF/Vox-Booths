# Pre-production authorization checklist

Complete and sign off this checklist **before any real user data is stored and before any production launch.** The development ADMIN/TEMP trust policy does not cover production, and nothing in this checklist is satisfied by it.

## Why it matters

- **No row-level security.** The database does not separate tenants. The runtime role `vb_app` can read every shop's and buyer's rows within its table grants. Every tenant decision is made in the API, so a single missing check can expose another seller's data.
- **Administrator access.** In the development project, anyone with the `postgres` password can grant itself `vb_owner` through the PostgreSQL creator-ADMIN grant. Production must not inherit that arrangement.
- **Inherited TEMP.** `vb_app` can create temporary objects through PUBLIC. That's acceptable in development, but production must review it against quota and abuse risk.

## 1. Shop-level (vendor) authorization in the API

- [ ] Every `/api/seller/*` route takes the shop from the **authenticated session** (`requireSeller`), never from the request body, query string or headers.
- [ ] Every read and write of shop-scoped data filters on the session's shop. This covers products, vendor orders, threads and replies, reviews and replies, payouts, payout accounts and verifications.
- [ ] Every route that takes a resource ID in the path checks ownership. A resource belonging to another shop returns **404**, not 403, so it doesn't reveal that the resource exists.
- [ ] Request bodies use allow-lists. Clients can never set `shop_id`, `status`, prices, fees, payouts, tax, `staff_role` or ownership fields.
- [ ] Suspended, pending and rejected shops can't publish listings, receive orders or get paid out, as enforced by the shop-status rules.
- [ ] All prices, fees, tax and payouts are calculated on the server, in integer cents.

## 2. Buyers, guests and staff

- [ ] Buyers can see their orders only through `buyer_id`. A matching email address never grants access.
- [ ] Guests reach an order only with its unguessable `access_key`.
- [ ] Message threads are visible only to their participants.
- [ ] Staff endpoints check the specific staff role (`support`, `moderator`, `super_admin`), not just `role = admin`. Each role gets the least privilege it needs.
- [ ] Staff actions write audit-log entries that name the actor.

## 3. Tests that must pass

- [ ] An automated **cross-tenant test for every seller endpoint**: seller A cannot read, list, change or delete seller B's resources. Missing coverage blocks launch.
- [ ] A staff role-matrix test covering every admin endpoint.
- [ ] Buyer and guest cross-access tests, including an attempt to claim an order by matching its email.
- [ ] Both test sets run against the real-database harness, not only mocks.
- [ ] An independent security review or penetration test of authorization and payment flows.

## 4. Database and platform

- [ ] Before launch, decide whether to add database **RLS** as a second layer. That requires a per-request identity, for example a transaction-local user and shop setting. Record the decision and the reasoning.
- [ ] A **separate production project** with its own roles, credentials and review. The development approval is never reused; production needs its own policy record with `scope` set to production, which the current validator refuses.
- [ ] Resolve the creator-ADMIN risk for production: a dedicated bootstrap operator, or Supabase-side removal of the grant.
- [ ] Review `vb_app` and `vb_migrator` grants against each migration: least privilege, and no TRUNCATE, DDL or history writes for `vb_app`.
- [ ] Data API stays disabled, and `voxbazaar` is never an exposed schema.
- [ ] SSL enforcement is ON, and every client connects with `sslmode=verify-full` and the Supabase root CA.
- [ ] Credentials are stored only in a secret manager and rotated on a schedule. Nothing appears in Git, logs, CI output or PR text.
- [ ] Network restrictions are considered for database access.

## 5. Operations and privacy

- [ ] Rate limits on authentication, checkout and messaging.
- [ ] Logs exclude passwords, tokens, card data and full addresses.
- [ ] Monitoring and alerting for authorization failures and unusual access patterns.
- [ ] Backup and restore tested, with a written incident-response plan.
- [ ] Sellers' home addresses are never public; only city and state are shown.
- [ ] INFORM Consumers Act verification for high-volume sellers.

## Sign-off

| Role | Name | Date |
| --- | --- | --- |
| Project owner | | |
| Independent reviewer | | |
