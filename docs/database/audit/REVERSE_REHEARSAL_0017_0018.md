# Reverse rehearsal 0017 and 0018 (local only)

Script: `docs/database/audit/tools/rehearse-reverse-0017-0018.sh`, run with `VBX_PG_IMAGE=postgres:17.11`.
Server: `PostgreSQL 17.11 (Debian 17.11-1.pgdg13+2) on x86_64-pc-linux-gnu`. Disposable cluster; no hosted connection.

| Step | Result |
| --- | --- |
| Build 0001-0016, schema-only `pg_dump` of `voxbazaar` (ACLs included) | 5494 lines |
| Apply 0017-0018, dump | 5649 lines, differs from 0016 |
| Reverse 0017 while 0018 is applied | refused (`VBX_ROLLBACK_REFUSED: 0017 is not the latest applied migration`) |
| Reverse 0018, then 0017 | both pass; `schema_migrations` back to 0001-0016 |
| Dump after reverse vs. dump at 0016 | **identical** |
| Apply 0017-0018 again, dump vs. first 0018 dump | **identical** |
| `verify-follows.sh` checks on the re-applied schema | 32 passed, 0 failed |

SHA-256 of the reverse scripts:

```
af644df49a204bac93a68dd62a1c57a3f817b3f90c0375656139566616b6da53  0017_shop_store_hours.down.sql.draft.txt
8f1586a21c8d61f72239b153946a2657fe23dc192f6bb8906fcbb11e4cfdb01a  0018_follows_and_reminders.down.sql.draft.txt
```

Not covered by the rehearsal: the data-bearing refusals (shops with store hours or days off, follows, reminders), since the
rehearsal schema holds no rows. Both scripts refuse while such rows exist.

Warning (also in the 0017 script header): `shops.store_hours` now also holds shop closures (days off). Reversing 0017 deletes
them together with the weekly schedules.
