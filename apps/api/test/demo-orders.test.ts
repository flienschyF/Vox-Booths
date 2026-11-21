import { describe, expect, test } from 'bun:test'
import { VENDOR_ORDER_FLOW } from '@voxbazaar/shared'
import { buildDemoOrders, demoStockChanges, demoHistory, DEMO_TEST_TIME } from '../db/demo-orders'
import { DEFAULT_SETTINGS } from '../src/lib/settings-defaults'
import { PRODUCTS, SHOPS } from '../db/fixtures.js'

// Offline only: no database, network or environment. The database re-checks every amount when the seed runs.
// Transitions the database accepts (vendor_orders_check_transition, migration 0005).
const DB_TRANSITIONS = new Set([
  'awaiting_shipment>shipped', 'awaiting_shipment>cancelled', 'awaiting_shipment>refunded', 'shipped>delivered', 'shipped>refunded',
  'delivered>refunded', 'preparing_pickup>ready_for_pickup', 'preparing_pickup>cancelled', 'preparing_pickup>refunded',
  'ready_for_pickup>picked_up', 'ready_for_pickup>refunded', 'picked_up>refunded'])
const orders = buildDemoOrders()
const vendorOrders = orders.flatMap(o => o.vendorOrders)
const paid = (v: (typeof vendorOrders)[number]) => v.subtotalCents + v.shippingCents + v.taxCents

describe('demo orders (local seed)', () => {
  test('are deterministic and use only synthetic identities', () => {
    expect(buildDemoOrders()).toEqual(orders)
    expect(orders.map(o => o.id)).toEqual(['VB-DEMO01', 'VB-DEMO02', 'VB-DEMO03', 'VB-DEMO04', 'VB-DEMO05', 'VB-DEMO06'])
    for (const o of orders) {
      expect(o.email.endsWith('@example.test')).toBe(true)
      expect(o.payment).toEqual({ status: 'paid', provider: 'none', paidAt: o.createdAt })
    }
    expect(orders.filter(o => o.buyerId === null)).toHaveLength(1) // one guest checkout
    expect(new Set(orders.map(o => o.buyerId))).toEqual(new Set(['usr_buyer_a', 'usr_buyer_b', null]))
  })

  test('follow the backend money rules in integer cents', () => {
    for (const o of orders) {
      const rate = DEFAULT_SETTINGS.fallbackTaxRates[o.address.state] ?? 0.06
      for (const v of o.vendorOrders) {
        const shop = (SHOPS as any[]).find(s => s.id === v.shopId)
        for (const l of v.items) {
          const p = (PRODUCTS as any[]).find(x => x.id === l.productId)
          expect(p.shopId).toBe(v.shopId)
          const opt = p.variants?.options?.find((x: any) => x.label === l.variant)
          expect(l.unitCents).toBe(opt?.priceCents ?? p.salePriceCents ?? p.priceCents)
          expect(l.lineCents).toBe(l.unitCents * l.quantity)
        }
        expect(v.subtotalCents).toBe(v.items.reduce((a, l) => a + l.lineCents, 0))
        const free = v.delivery === 'pickup' || (shop.shipping.freeOverCents != null && v.subtotalCents >= shop.shipping.freeOverCents)
        expect(v.shippingCents).toBe(free ? 0 : shop.shipping.flatRateCents)
        expect(v.taxCents).toBe(Math.round((v.subtotalCents + v.shippingCents) * rate))
        expect(v.platformFeeCents).toBe(Math.round(v.subtotalCents * DEFAULT_SETTINGS.platformFeeRate))
        expect(v.payoutCents).toBe(v.subtotalCents + v.shippingCents - v.platformFeeCents) // tax is never paid out
        for (const n of [v.subtotalCents, v.shippingCents, v.taxCents, v.platformFeeCents, v.payoutCents]) expect(Number.isSafeInteger(n) && n >= 0).toBe(true)
      }
      expect(o.itemsCents).toBe(o.vendorOrders.reduce((a, v) => a + v.subtotalCents, 0))
      expect(o.shippingCents).toBe(o.vendorOrders.reduce((a, v) => a + v.shippingCents, 0))
      expect(o.taxCents).toBe(o.vendorOrders.reduce((a, v) => a + v.taxCents, 0))
      expect(o.totalCents).toBe(o.itemsCents + o.shippingCents + o.taxCents)
    }
    // Pinned so an accidental change to fixtures or rules is noticed in review.
    expect(orders.map(o => o.totalCents)).toEqual([12733, 5936, 4005, 4059, 9653, 16000])
  })

  test('only use status transitions the API and the database both allow', () => {
    const covered = new Set<string>()
    for (const v of vendorOrders) {
      expect(v.initialStatus).toBe(v.delivery === 'pickup' ? 'preparing_pickup' : 'awaiting_shipment')
      let from: string = v.initialStatus
      covered.add(from)
      for (const s of v.steps) {
        expect(DB_TRANSITIONS.has(from + '>' + s.to)).toBe(true)
        // Refund transitions are made by the refund service, not by the fulfilment flow.
        if (s.to !== 'refunded') expect(VENDOR_ORDER_FLOW[from] || []).toContain(s.to)
        expect(['buyer', 'seller', 'staff', 'system']).toContain(s.actorType)
        from = s.to; covered.add(from)
      }
      expect(v.finalStatus).toBe(from)
    }
    for (const status of ['awaiting_shipment', 'shipped', 'delivered', 'preparing_pickup', 'ready_for_pickup', 'picked_up', 'cancelled', 'refunded'])
      expect(covered).toContain(status)
  })

  test('refunds match the refund service and never exceed what was paid', () => {
    for (const v of vendorOrders) {
      const total = v.refunds.reduce((a, r) => a + r.amountCents, 0)
      expect(total).toBeLessThanOrEqual(paid(v))
      for (const r of v.refunds) expect(r.amountCents).toBeGreaterThan(0)
      if (v.finalStatus === 'cancelled') expect(v.refunds).toEqual([expect.objectContaining({ kind: 'seller_cancel', amountCents: paid(v), withStatusChange: true })])
      if (v.finalStatus === 'refunded') expect(v.refunds.filter(r => r.withStatusChange)).toHaveLength(1)
      for (const r of v.refunds) if (!r.withStatusChange) expect(r.amountCents).toBeLessThan(paid(v))
      if (v.finalStatus === 'refunded') expect(total).toBe(paid(v))
      if (v.refunds.length && total < paid(v)) {
        expect(['delivered', 'picked_up']).toContain(v.finalStatus)
        expect(demoHistory(v, '').at(-1)!.status).toBe('partially_refunded')
      }
    }
    expect(vendorOrders.some(v => v.refunds.length && v.refunds.reduce((a, r) => a + r.amountCents, 0) < paid(v))).toBe(true)
  })

  test('stock changes keep every product at or above zero and give cancelled stock back', () => {
    const changes = demoStockChanges(orders)
    for (const [id, delta] of changes) {
      const p = (PRODUCTS as any[]).find(x => x.id === id)
      expect(p.stock + delta).toBeGreaterThanOrEqual(0)
    }
    const cancelled = vendorOrders.filter(v => v.finalStatus === 'cancelled').flatMap(v => v.items.map(l => l.productId))
    for (const id of cancelled) if (!vendorOrders.some(v => v.finalStatus !== 'cancelled' && v.items.some(l => l.productId === id))) expect(changes.has(id)).toBe(false)
  })

  test('use one event time (the seed transaction time) and never a date before the catalog', () => {
    const at = '2026-12-24T10:30:00.000Z'
    const built = buildDemoOrders(undefined, undefined, at)
    const times = built.flatMap(o => [o.createdAt, o.payment.paidAt, ...o.vendorOrders.flatMap(v => [...v.steps.map(s => s.at), ...v.refunds.map(r => r.at)])])
    expect(new Set(times)).toEqual(new Set([at]))
    for (const v of built.flatMap(o => o.vendorOrders)) for (const h of demoHistory(v, at)) expect(h.at).toBe(at)
    const lastProduct = (PRODUCTS as any[]).map(p => p.createdAt).sort().at(-1)
    expect(Date.parse(DEMO_TEST_TIME)).toBeGreaterThan(Date.parse(lastProduct))
    expect(() => buildDemoOrders(undefined, undefined, 'not a date')).toThrow('ISO timestamp')
    // Built with a different time, everything except timestamps is identical.
    const strip = (x: unknown) => JSON.parse(JSON.stringify(x).replace(/"20\d\d-[^"]+Z"/g, '"T"'))
    expect(strip(built)).toEqual(strip(orders))
  })

  test('respects a different platform fee and tax table', () => {
    const custom = buildDemoOrders({ platformFeeRate: 0.1, fallbackTaxRates: {} })
    for (const v of custom.flatMap(o => o.vendorOrders)) {
      expect(v.platformFeeCents).toBe(Math.round(v.subtotalCents * 0.1))
      expect(v.taxCents).toBe(Math.round((v.subtotalCents + v.shippingCents) * 0.06))
    }
  })
})
