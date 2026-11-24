import type { SQL, TransactionSQL } from 'bun'
import type { PaymentMonitorStore } from './payment-monitor'
import { EXPIRY_RETRY_ALLOWANCE_MS, MONITOR_LEASE_MS } from './payment-monitor'

/** Verify connected identity and effective privileges; URL usernames alone are insufficient. */
export async function assertPaymentMonitorPrivileges(client: SQL, expectedRole = 'vb_app') {
  const [r] = await client`select current_user as role, session_user as session,
    exists(select 1 from pg_roles r where (r.rolsuper or r.rolbypassrls or r.rolcreaterole or r.rolcreatedb or r.rolreplication
      or r.rolname in ('vb_owner','vb_migrator')) and pg_has_role(current_user,r.oid,'MEMBER')) as elevated,
    has_table_privilege(current_user,'orders','SELECT') and has_column_privilege(current_user,'orders','payment','UPDATE')
      and has_table_privilege(current_user,'vendor_orders','SELECT') and has_column_privilege(current_user,'vendor_orders','status','UPDATE')
      and has_column_privilege(current_user,'audit_log','actor','INSERT') and has_column_privilege(current_user,'audit_log','action','INSERT')
      and (pg_get_serial_sequence('audit_log','id') is null or has_sequence_privilege(current_user,pg_get_serial_sequence('audit_log','id'),'USAGE')) as permitted`
  if (!r || r.role !== expectedRole || r.session !== expectedRole || r.elevated || !r.permitted)
    throw new Error('Payment monitor connected role or privileges are unsafe')
}

// Separate bounded transactions for this worker; API/webhook connection defaults are untouched.
export function createPaymentMonitorStore(client: SQL): PaymentMonitorStore {
  const bounded = <T>(work: (tx: TransactionSQL) => Promise<T>) => client.begin(async tx => {
    await tx.unsafe("set local lock_timeout = '1s'")
    await tx.unsafe("set local statement_timeout = '5s'")
    return work(tx)
  })
  return {
    databaseTime: async () => Number((await client`select floor(extract(epoch from clock_timestamp())*1000) as at`)[0].at),
    transaction: work => bounded(tx => work({
      databaseTime: async () => Number((await tx`select floor(extract(epoch from clock_timestamp())*1000) as at`)[0].at),
      async lockOrder(id) { const [row] = await tx`select * from orders where id = ${id} for update`; return row || null },
      async vendorOrders(id) { return [...await tx`select * from vendor_orders where order_id = ${id} order by id for update`] },
      async payment(id, payment) { await tx`update orders set payment = ${payment} where id = ${id}` },
      async audit(actor, action) { await tx`insert into audit_log(actor, action) values(${actor}, ${action})` },
    })),
    claim: (limit, at, leaseMs) => bounded(async tx => {
      const token = crypto.randomUUID()
      // Claim scheduling commits before row validation: crashes/timeouts/invalid heads cannot starve later rows.
      const rows = await tx`with candidates as (
        select id from orders
        where payment->>'provider' = 'stripe' and payment->>'status' = 'requires_payment'
          and (payment->'stockReleasedAt' is null or payment->'stockReleasedAt' = 'null'::jsonb)
          and (payment->'reconciliationRequired' is null or payment->'reconciliationRequired' in ('null'::jsonb,'false'::jsonb))
          and (payment->'refundReconciliationRequired' is null or payment->'refundReconciliationRequired' in ('null'::jsonb,'false'::jsonb))
          and (case when (payment->'paymentMonitor'->>'nextCheckAtMs') ~ '^[0-9]{1,16}$'
          then (case when (payment->'paymentMonitor'->>'nextCheckAtMs')::numeric <= ${at + 86400_000}::numeric
            then (payment->'paymentMonitor'->>'nextCheckAtMs')::numeric else 0 end) else 0 end) <= ${at}::numeric
        order by (case when (payment->'paymentMonitor'->>'lastCheckedAtMs') ~ '^[0-9]{1,16}$'
          then (payment->'paymentMonitor'->>'lastCheckedAtMs')::numeric else extract(epoch from created_at) * 1000 end), created_at, id
        limit ${limit} for update skip locked
      ) update orders o set payment = jsonb_set(o.payment, '{paymentMonitor}',
        (case when jsonb_typeof(o.payment->'paymentMonitor') = 'object' then o.payment->'paymentMonitor' else '{}'::jsonb end) ||
        jsonb_build_object('claimToken', ${token}::text, 'lastCheckedAtMs', ${at}::bigint, 'nextCheckAtMs', ${at + leaseMs}::bigint))
        from candidates c where o.id = c.id returning o.id`
      return rows.map((r: any) => ({ id: r.id, token }))
    }),
    queue: (at, policy) => bounded(async tx => {
      const [r] = await tx`select
        count(*) filter (where payment->>'status' = 'requires_payment' and payment->>'stockReleasedAt' is null) as unresolved,
        count(*) filter (where payment->>'status' = 'requires_payment' and payment->>'stockReleasedAt' is null
          and extract(epoch from created_at)*1000 <= ${at - policy.warnMinutes * 60_000}::numeric) as warning_age,
        count(*) filter (where payment->>'status' = 'requires_payment' and payment->>'stockReleasedAt' is null
          and extract(epoch from created_at)*1000 <= ${at - policy.reconcileMinutes * 60_000}::numeric
          and case when pg_input_is_valid(payment->>'reservationExpiresAt','timestamp with time zone') then
            extract(epoch from (payment->>'reservationExpiresAt')::timestamptz)*1000 + ${EXPIRY_RETRY_ALLOWANCE_MS}::numeric <= ${at}::numeric else false end
          and case when payment->>'expiryNextAttemptAtMs' is null then true
            when payment->>'expiryNextAttemptAtMs' ~ '^[0-9]{1,16}$' then (payment->>'expiryNextAttemptAtMs')::numeric + ${MONITOR_LEASE_MS}::numeric <= ${at}::numeric else false end) as reconciliation_age,
        count(*) filter (where payment->>'status' = 'requires_payment' and payment->>'stockReleasedAt' is null
          and (payment->>'reconciliationRequired' = 'true' or payment->>'refundReconciliationRequired' = 'true')) as review_required,
        count(*) filter (where payment->>'status' = 'requires_payment' and payment->>'stockReleasedAt' is null
          and payment->'paymentMonitor'->>'reason' = 'INVALID_LOCAL_STATE') as invalid_local_state,
        coalesce(max(${at}::numeric - extract(epoch from created_at)*1000)
          filter (where payment->>'status' = 'requires_payment' and payment->>'stockReleasedAt' is null),0) as oldest_age
        from orders where payment->>'provider' = 'stripe'`
      const number = (v: any) => { const n = Number(v); if (!Number.isFinite(n) || n > Number.MAX_SAFE_INTEGER) throw new Error('Invalid monitor aggregate'); return Math.max(0, Math.trunc(n)) }
      return { unresolved: number(r.unresolved), warningAge: number(r.warning_age), reconciliationAge: number(r.reconciliation_age), reviewRequired: number(r.review_required), invalidLocalState: number(r.invalid_local_state), oldestUnresolvedAgeMs: number(r.oldest_age) }
    }),
  }
}
