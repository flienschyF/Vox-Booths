# Mail outbox worker runbook

`apps/api/src/jobs/mail-outbox-worker.ts` delivers the mail that the database queues in `voxbazaar.mail_outbox`. Today that is only password-reset links (0009 allows only `password_reset`). It's an explicit operator command: the API and the migration runner never start it. Migration 0011 needs a reset mail delivered by this worker in the last 24 hours (operator step B in `docs/database/migrations/OPERATOR_STEPS_0008_0013.md`).

## Database contract (0009)

The worker uses only these three functions, which 0009 grants to `vb_mailer`, and no table:

```sql
voxbazaar.claim_outbox(p_limit integer)
  RETURNS TABLE (id bigint, to_email text, template text, payload jsonb, claim_token text)
voxbazaar.complete_outbox(p_id bigint, p_claim_token text) RETURNS boolean
voxbazaar.fail_outbox(p_id bigint, p_claim_token text, p_error text) RETURNS void
```

- Every call runs on its own in autocommit, never in a transaction, so a claim is committed before anything is sent.
- **Claims:**
  - leased for 5 minutes, with a hard expiry: a late `complete_outbox`/`fail_outbox` is refused;
  - an attempt is counted at claim time, 5 at most;
  - links older than 1 hour are never sent;
  - the limit is clamped to 1–50.
- Delivery is at least once. A mail whose send finished after its lease expired is offered again. The worker sends `Idempotency-Key: vb-mail-outbox-<id>` so the provider can de-duplicate that retry.
- The idempotency key is `vb-mail-outbox-<id>`. Resend keeps it for 24 hours and requires an identical payload for the same key, so don't change `MAIL_FROM` or `WEB_URL` while mail is still pending.

## Behaviour

| Provider answer | Worker action | Result |
| --- | --- | --- |
| 2xx | `complete_outbox` | Sent. If the lease expired meanwhile, it's logged as `mail_outbox_ack_stale` and the mail is offered again. |
| 4xx (not 401, 403, 409 or 429) | `fail_outbox(id, token, 'provider_rejected_<status>')` | Released at once and retried on the next run. Dead after 5 attempts. |
| 409 with error name `invalid_idempotent_request` (the key was used with a different payload) | `fail_outbox(id, token, 'provider_rejected_409_idempotency')` | As other rejections. Only the error name is read from the body; the body is never logged. |
| Timeout (10 s), network error, 409 `concurrent_idempotent_requests` or any other 409, 429, 5xx | Nothing; **the batch stops** | The claimed mails keep their leases and are offered again after 5 minutes. That's the backoff: `fail_outbox` would release them at once. |
| 401 / 403 | Nothing; the batch stops; exit 1 | The mails keep their leases and are offered again after 5 minutes; the attempt was already counted at claim (0009), so a key problem lasting about 25 minutes or more uses up attempts. Fix the key quickly. |
| Unknown template or malformed payload | `fail_outbox(…, 'unknown_template' / 'invalid_payload')` | Never sent |

- No new send starts more than 4 minutes after the claim, so acknowledgements land inside the lease.
- **Logs** are one JSON line per event: event, outbox id, provider status, fixed code. A summary line `mail_outbox_batch` ends each run. Logs never contain a recipient, subject, body, reset token, claim token, API key or provider response text. The error text stored in the database is a fixed code too.

## Configuration

| Variable | Rule |
| --- | --- |
| `MAIL_WORKER_DATABASE_URL` | **Secret.** The `vb_mailer` login (Supabase pooler form `vb_mailer.<project>` accepted). `vb_app`, `vb_migrator` or any other role is refused before connecting. Must differ from `DATABASE_URL` and `MIGRATION_DATABASE_URL`. Pool size 1. |
| `DATABASE_CONNECTION_MODE`, `DATABASE_SSL_MODE`, `DATABASE_SSL_CA_FILE`, `DATABASE_SCHEMA` | As for the API (Session Pooler, `verify-full`, Supabase root CA, `voxbazaar`) |
| `RESEND_API_KEY` | **Secret.** Empty means mail is off: the worker logs `mail_worker_disabled` once and exits 0 without connecting. |
| `MAIL_FROM` | An address on the verified sender domain |
| `WEB_URL` | The exact origin of the web app (https outside local). The reset link is `<WEB_URL>/reset-password?token=…` |
| `MIGRATION_DATABASE_URL` | Must **not** be set: the worker refuses migration credentials |

After connecting, the worker refuses to run unless all of the following hold:
- `current_user` and `session_user` are `vb_mailer`;
- it has no elevated membership (superuser, `vb_owner`, `vb_migrator`, `vb_app` or `postgres`);
- it may execute the three functions;
- it has **no** table privilege and **no** column privilege (`SELECT`, `INSERT`, `UPDATE`, `REFERENCES`) on `voxbazaar.mail_outbox`.

The functions are always called by their schema-qualified names (`voxbazaar.claim_outbox`, `voxbazaar.complete_outbox`, `voxbazaar.fail_outbox`), so the search path can't redirect them.

## Running it

```
bun --no-env-file src/jobs/mail-outbox-worker.ts --run  [--batch=10]                       # one batch (cron every minute)
bun --no-env-file src/jobs/mail-outbox-worker.ts --loop [--batch=10] [--interval-ms=15000]  # long-running process
```

- **Loop mode:**
  - a full batch is followed at once by the next one;
  - a quiet outbox waits `--interval-ms`;
  - failures back off, doubling up to 5 minutes;
  - SIGTERM/SIGINT finishes the current mail and exits 0.
- **Exit codes:** 0 = done (or mail off), 2 = degraded (deferred or unacknowledged mail), 1 = failed.
- One process is the intended deployment. A second process is safe: claims use `SKIP LOCKED` and per-claim tokens. It just isn't needed.

## Real-database run (with the DB team)

The tests in `apps/api/test/mail-outbox-worker.test.ts` use a fake database and provider. The real-database proof is done with the DB team, on a disposable cluster first and never on a shared or hosted database without the owner's written approval:

1. **Disposable PG17** (Windows tooling) or a local replica, after 0009, with `roles.sql` creating `vb_mailer` with its own random password:
   1. Queue a reset with `select voxbazaar.request_password_reset('<synthetic @example.test user>')` as the operator.
   2. Run the worker with `MAIL_WORKER_DATABASE_URL` for `vb_mailer` and a **fake provider** injected through `fetchImpl` (the `main()` dependency used by the tests), or `RESEND_API_KEY` empty for the "mail off" path. `RESEND_ENDPOINT` is a fixed constant, so the worker can't be pointed at another URL: the stub must be passed in code by a small harness that calls `main()` with the real database client.
   3. Check by counts only:
      - the row has `sent_at` set and an empty payload;
      - the attempt count;
      - after a stub 500 and a 5-minute wait, the mail is offered again;
      - after a stub 422, `last_error = 'provider_rejected_422'`.
2. **Role refusal:** run the worker with a `vb_app` URL (refused by configuration) and with a `vb_mailer` login that was given an extra grant on a throwaway cluster (refused at the role check).
3. **Staging (Supabase development), only after owner approval:** operator step B (the canary reset) with the real Resend key and the verified sender domain. 0011 then accepts for 24 hours.

## Open points for the DB team

- **No retry delay in `fail_outbox`:** it releases a mail immediately. The worker uses lease expiry as the backoff for temporary provider failures, so those don't record `last_error`.
- **Attempts are counted at claim:** a provider outage longer than about 25 minutes (5 leases) uses up a mail's attempts. Reset links expire after 1 hour anyway.
- **Recipients in the audit log:** `claim_outbox` and `fail_outbox` write `'Mail gave up after 5 attempts (…) to <email>'` into `audit_log`, which Marketplace Admin shows. That puts an address in a log.
- **Monitoring:** there's no outbox health function for `vb_mailer` (pending count, oldest pending age, dead count). The worker can't report backlog.
