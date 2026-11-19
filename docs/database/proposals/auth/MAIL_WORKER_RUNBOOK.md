# Mail worker runbook (password-reset outbox, proposed 0009)

Status: proposal. It applies only once 0009 and the mail worker exist in an environment.

## Design in one paragraph

`request_password_reset(email)` creates the reset link **inside the database**. It stores only the link's SHA-256 in `password_resets` and puts the raw link into `mail_outbox`. The API (`vb_app`) receives nothing and cannot read either table (E01, E03, E04). The mail worker runs as its own process with its own credential, role `vb_mailer`. It can only:
- **claim:** `claim_outbox(limit)` returns up to 50 mails with a `claim_token` each and leases them for 5 minutes;
- **confirm:** `complete_outbox(id, claim_token)`;
- **report a failure:** `fail_outbox(id, claim_token, error)`. Both calls are ignored for a stale claim token (revision 6) **or an expired lease** (revision 9); see MAILER_CONTRACT.md §3a for the timing rules: provider timeout ≤ 60 s, send ≤ 2 min, idempotency key = mail id, no send started with less than 2 min of lease left.

It cannot read accounts, sessions or reset tables, and cannot create links (E15–E17). Every final state (sent, expired, dead) clears the token from the payload (E12–E14).

## Worker loop

```
loop every few seconds:
  rows = claim_outbox(10)
  for each row: try send(row.to_email, template(row.template, row.payload.token))
                  ok    -> complete_outbox(row.id, row.claim_token)
                  error -> fail_outbox(row.id, row.claim_token, short provider error, no token in it)
```

- Never log `payload` and never put it in error messages.
- Keep the `vb_mailer` credential only in the worker's secret store, never in the API's.
- Two workers can run at once: claims use `FOR UPDATE SKIP LOCKED`, so a mail is never given to both (L23).

## Failure handling (tested)

| Situation | What happens | Test |
| --- | --- | --- |
| Worker crashes after claiming | the lease expires after 5 minutes, then the mail is offered again | E10 |
| Provider rejects or times out | `fail_outbox` records the error and releases the lease at once | E11 |
| 5 failed attempts | the mail is marked dead, its token cleared, and an audit row written; it is never offered again | E12 |
| The link is older than 1 hour before it could be sent | never sent; marked dead, token cleared | E13 |
| A send is confirmed twice | the second confirmation changes nothing | E14 |

## Recovery procedures

| Problem | Action | Who |
| --- | --- | --- |
| Mail provider down | Nothing to do in the database. Mails retry up to 5 times; links expire after 1 hour. After the outage, users request a new link. The limit of 3 per hour is per account, so normal users are not blocked. | ops |
| Worker stopped for longer than 1 hour | Restart the worker. Expired links are cleared at the next claim and never sent. Users request a new link. | ops |
| Many dead mails | Check `audit_log` for "Mail gave up after 5 attempts" and the provider's status. No replay: a dead mail's token is already gone by design. | ops |
| `vb_mailer` credential leaked | Rotate the password (operator step, owner approval). Then request new links for any account that may have been affected. A leaked credential gives access only to mails still unsent and less than 1 hour old. | operator + owner |
| A user says the email never arrived | Support asks them to request again. More than 3 requests in an hour are silently ignored, and the response is identical either way (no enumeration). | Support |
| Need to stop all reset emails at once | Stop the worker. Requests still queue (bounded by the limit and expiry), and nothing is sent until it restarts. | ops |

## Read-only checks for monitoring (owner/ops, not `vb_app`)

```sql
SELECT count(*) FILTER (WHERE sent_at IS NULL AND dead_at IS NULL) AS pending,
       count(*) FILTER (WHERE dead_at IS NOT NULL AND created_at > now() - interval '1 day') AS dead_24h,
       max(now() - created_at) FILTER (WHERE sent_at IS NULL AND dead_at IS NULL) AS oldest_pending
  FROM voxbazaar.mail_outbox;
```
