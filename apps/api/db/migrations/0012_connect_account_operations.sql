-- MIGRATION 0012: Stripe Connect onboarding journal (connect_account_operations), required by PR #60 (connect-store.ts
-- ready()). From docs/database/proposals/CONNECT_ONBOARDING_OPERATIONS.sql.draft.txt, adapted to SQL policy v4: the trigger
-- functions pin search_path = pg_catalog, voxbazaar, pg_temp; $fn$ quoting. Table, checks, triggers and grants unchanged.
-- Applied by the repository runner (apps/api/db/migrate.ts / migrate-pg17.ts) in manifest order. DO NOT APPLY before the
-- backend chain #64-#78 is merged: 0010 revokes direct writes that the previous API still makes. Operator steps between
-- 0009 and 0010 (first Super Admin enrolment, canary reset mail): docs/database/migrations/OPERATOR_STEPS_0008_0013.md.
-- Reverse: docs/database/rollback/0012_connect_account_operations.down.sql.draft.txt (operator script).
-- Design documents named below (IMPLEMENTATION_PLAN.md, MAILER_CONTRACT.md, BACKEND_COORDINATION.md, REVISION_*.md) are in
-- docs/database/proposals/auth/ on branch db/revision-11 (tree 679a2bb6), with the PG17.11 run evidence.
CREATE TABLE voxbazaar.connect_account_operations (
 shop_id text PRIMARY KEY REFERENCES voxbazaar.payout_accounts(shop_id),
 operation_key text NOT NULL UNIQUE CHECK (operation_key ~ '^vb-connect-test-[a-f0-9-]{36}-account-v1$'),
 platform_account_id text NOT NULL CHECK (platform_account_id ~ '^acct_[A-Za-z0-9]+$'),
 api_version text NOT NULL,
 request_parameters jsonb NOT NULL CHECK (jsonb_typeof(request_parameters)='object'),
 request_sha256 text NOT NULL CHECK (request_sha256 ~ '^[a-f0-9]{64}$'),
 state text NOT NULL DEFAULT 'prepared' CHECK (state IN ('prepared','not_sent','in_flight','needs_reconciliation','linked','rejected')),
 attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
 first_attempt_at timestamptz,
 first_dispatch_at timestamptz,
 -- Missing legacy telemetry is unknown; only a new protocol row can prove no dispatch.
 dispatch_state text NOT NULL DEFAULT 'legacy_unknown' CHECK (dispatch_state IN ('never_dispatched','possible','legacy_unknown')),
 lease_expires_at timestamptz,
 claim_token uuid,
 linked_account_id text UNIQUE CHECK (linked_account_id ~ '^acct_[A-Za-z0-9]+$'),
 candidate_account_id text CHECK (candidate_account_id ~ '^acct_[A-Za-z0-9]+$'),
 last_error_code text CHECK (length(last_error_code)<=80),
 response_sha256 text CHECK (response_sha256 ~ '^[a-f0-9]{64}$'),
 last_request_outcome text CHECK (last_request_outcome IN ('not_sent','unknown','response')),
 retry_policy text NOT NULL DEFAULT 'review' CHECK (retry_policy IN ('replay','review')),
 provider_http_status integer CHECK (provider_http_status BETWEEN 100 AND 599),
 next_attempt_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK ((state='in_flight' AND claim_token IS NOT NULL AND lease_expires_at IS NOT NULL) OR (state<>'in_flight' AND claim_token IS NULL AND lease_expires_at IS NULL)),
 CHECK ((state='linked')=(linked_account_id IS NOT NULL)),
 CHECK ((attempt_count=0)=(first_attempt_at IS NULL)),
 CHECK ((dispatch_state='possible' AND first_dispatch_at IS NOT NULL) OR (dispatch_state IN ('never_dispatched','legacy_unknown') AND first_dispatch_at IS NULL)),
 CHECK ((request_parameters->'metadata'->>'shop_id'=shop_id AND request_parameters->'metadata'->>'connect_operation_key'=operation_key) IS TRUE)
);
CREATE FUNCTION voxbazaar.protect_connect_operation() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.state<>'prepared' OR NEW.attempt_count<>0 OR NEW.linked_account_id IS NOT NULL OR NEW.dispatch_state<>'never_dispatched' OR NEW.first_dispatch_at IS NOT NULL THEN
   RAISE EXCEPTION 'Connect operations must start prepared' USING ERRCODE='23514';
  END IF;
 ELSE
  IF OLD.dispatch_state='never_dispatched' AND NEW.dispatch_state='possible' THEN
   IF OLD.state<>'in_flight' OR NEW.state<>'in_flight' OR OLD.claim_token IS DISTINCT FROM NEW.claim_token OR OLD.lease_expires_at<=clock_timestamp() THEN
    RAISE EXCEPTION 'Connect dispatch requires an active fenced claim' USING ERRCODE='23514';
   END IF;
   NEW.first_dispatch_at:=clock_timestamp();
  END IF;
  IF ROW(NEW.shop_id,NEW.operation_key,NEW.platform_account_id,NEW.api_version,NEW.request_parameters,NEW.request_sha256,NEW.created_at)
    IS DISTINCT FROM ROW(OLD.shop_id,OLD.operation_key,OLD.platform_account_id,OLD.api_version,OLD.request_parameters,OLD.request_sha256,OLD.created_at)
   OR (OLD.first_attempt_at IS NOT NULL AND NEW.first_attempt_at IS DISTINCT FROM OLD.first_attempt_at)
   OR (OLD.first_dispatch_at IS NOT NULL AND NEW.first_dispatch_at IS DISTINCT FROM OLD.first_dispatch_at)
   OR (OLD.dispatch_state<>'never_dispatched' AND NEW.dispatch_state IS DISTINCT FROM OLD.dispatch_state)
   OR (OLD.retry_policy='review' AND NEW.retry_policy<>'review')
   OR NEW.attempt_count<OLD.attempt_count
   OR (OLD.linked_account_id IS NOT NULL AND NEW.linked_account_id IS DISTINCT FROM OLD.linked_account_id)
   OR (OLD.state IN ('linked','rejected') AND NEW.state<>OLD.state)
   OR (NEW.state='prepared' AND OLD.state<>'prepared') THEN
   RAISE EXCEPTION 'Connect operation identity or terminal state is immutable' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END
$fn$;
CREATE TRIGGER protect_connect_operation BEFORE INSERT OR UPDATE ON voxbazaar.connect_account_operations
 FOR EACH ROW EXECUTE FUNCTION voxbazaar.protect_connect_operation();
CREATE FUNCTION voxbazaar.protect_connect_binding() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, voxbazaar, pg_temp
AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND OLD.stripe_account_id IS NOT NULL AND NEW.stripe_account_id IS DISTINCT FROM OLD.stripe_account_id THEN
  RAISE EXCEPTION 'Connect account binding is immutable' USING ERRCODE='23514';
 END IF;
 IF NEW.stripe_account_id IS NOT NULL AND (TG_OP='INSERT' OR OLD.stripe_account_id IS NULL) THEN
  IF NOT EXISTS (SELECT 1 FROM voxbazaar.connect_account_operations WHERE shop_id=NEW.shop_id AND state='linked' AND linked_account_id=NEW.stripe_account_id) THEN
   RAISE EXCEPTION 'Connect account requires verified operation' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END
$fn$;
CREATE TRIGGER protect_connect_binding BEFORE INSERT OR UPDATE ON voxbazaar.payout_accounts
 FOR EACH ROW EXECUTE FUNCTION voxbazaar.protect_connect_binding();
REVOKE ALL ON voxbazaar.connect_account_operations FROM PUBLIC,vb_app;
GRANT SELECT,INSERT ON voxbazaar.connect_account_operations TO vb_app;
GRANT UPDATE(state,attempt_count,first_attempt_at,lease_expires_at,claim_token,linked_account_id,candidate_account_id,last_error_code,response_sha256,last_request_outcome,retry_policy,provider_http_status,next_attempt_at,dispatch_state,updated_at)
 ON voxbazaar.connect_account_operations TO vb_app;
REVOKE ALL ON FUNCTION voxbazaar.protect_connect_operation(),voxbazaar.protect_connect_binding() FROM PUBLIC;
