# Migration numbering register

**Rule (owner-approved 2026-11-30):** a proposal or plan never reserves a migration number. The DB team assigns the **next free number when the
migration PR is opened**, writes it here in the same PR, and renumbers (file name, `manifest.json`, rollback draft, tests)
if another migration merges first. `apps/api/db/migrations/manifest.json` on `main` is the source of truth for what is taken.

## Taken (on `main`)

| Number | Migration | Applied to the development project |
| --- | --- | --- |
| 0001–0007 | baseline, payment safety, indexes, runtime privileges, status integrity, order items, financial integrity | 2026-11-25 (H6) |
| 0008–0013 | staff identity, session lineage + auth hardening, direct auth writes, password-reset cutover, Connect operations, staff MFA lock | 0008–0009 H6, 0010–0013 H9 |
| 0014 | `0014_audit_log_email_privacy` | 2026-11-25 (H9) |

## Planned work that will need a number (none assigned)

Listed in the order the DB team expects them; the order changes if priorities do.

| Work | Plan | Number written in the plan | Status |
| --- | --- | --- | --- |
| Read-only backup role grants (`vb_backup`) | `docs/database/DEV_BACKUP_PLAN.md` | "0015" | waiting for the owner's decision on `vb_backup` |
| Stripe Tax | `docs/STRIPE_TAX_INTEGRATION_PLAN.md` | "0015" | plan only |
| Shippo shipping | `docs/SHIPPO_INTEGRATION_PLAN.md` | "0014" (outdated: 0014 is taken) | plan only |
| Event Bazaar | `docs/proposals/EVENT_BAZAAR.md`, `docs/database/proposals/event-bazaar/MIGRATION_PLAN.md` | none (E1, E2) | design approved 2026-11-30; E1/E2 SQL drafts tested locally; target mid/late January 2027 |

The numbers written in those plans are **not** reservations. If they ship in the order above, they become 0015, 0016,
0017 and 0018–0019 (Event Bazaar is two migrations).
