-- Approved additive migration; PREPARED ONLY, NOT APPLIED.
-- Deliberately not loaded by db/migrate.ts or API startup.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE public.stripe_webhook_events (
  event_id          text PRIMARY KEY,
  event_type        text NOT NULL,
  object_id         text NOT NULL,
  stripe_account_id text,
  livemode          boolean NOT NULL,
  payload_sha256    char(64) NOT NULL
                    CHECK (payload_sha256 ~ '^[a-f0-9]{64}$'),
  outcome           text NOT NULL CHECK (outcome IN ('processed', 'ignored')),
  processed_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX stripe_webhook_events_object_idx
  ON public.stripe_webhook_events (object_id, event_type);

CREATE TABLE public.seller_transfer_operations (
  vendor_order_id    text PRIMARY KEY
                     REFERENCES public.vendor_orders(id) ON DELETE RESTRICT,
  idempotency_key    text NOT NULL UNIQUE,
  amount_cents       integer NOT NULL CHECK (amount_cents > 0),
  currency           text NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),
  destination_account_id text NOT NULL,
  source_charge_id   text NOT NULL,
  stripe_transfer_id text UNIQUE,
  state             text NOT NULL DEFAULT 'pending'
                    CHECK (state IN (
                      'pending', 'in_flight', 'succeeded',
                      'failed', 'needs_reconciliation'
                    )),
  attempt_count     integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  lease_expires_at  timestamptz,
  last_error_code   varchar(64),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  completed_at      timestamptz,
  CHECK ((state = 'succeeded') = (completed_at IS NOT NULL)),
  CHECK (state <> 'succeeded' OR stripe_transfer_id IS NOT NULL),
  CHECK (state <> 'in_flight' OR lease_expires_at IS NOT NULL)
);

CREATE INDEX seller_transfer_operations_work_idx
  ON public.seller_transfer_operations (state, lease_expires_at);

REVOKE ALL ON TABLE public.stripe_webhook_events FROM PUBLIC;
REVOKE ALL ON TABLE public.seller_transfer_operations FROM PUBLIC;

COMMIT;
