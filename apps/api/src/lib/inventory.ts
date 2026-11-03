import { type Tx } from './db'
import { fail } from './http'

/** Applies (sign = -1) or restores (sign = +1) stock for every line of the given vendor orders. */
export async function adjustStock(tx: Tx, items: any[], sign: 1 | -1) {
  // Deterministic product lock order across checkout and cancellation.
  const ordered = [...items].sort((a,b) => String(a.productId) < String(b.productId) ? -1 : String(a.productId) > String(b.productId) ? 1 : 0)
  for (const l of ordered) {
    const [p] = await tx`select id, stock, variants from products where id = ${l.productId} for update`
    if (!p) continue
    const opt = p.variants?.options?.find((o: any) => o.label === l.variant)
    if (opt && opt.stock != null) {
      const next = opt.stock + sign * l.quantity
      if (next < 0) fail(409, 'CONFLICT', `“${l.title}” just sold out.`)
      const variants = { ...p.variants, options: p.variants.options.map((o: any) => (o.label === l.variant ? { ...o, stock: next } : o)) }
      await tx`update products set variants = ${variants}, updated_at = now() where id = ${p.id}`
    } else if (p.stock != null) {
      const next = p.stock + sign * l.quantity
      if (next < 0) fail(409, 'CONFLICT', `“${l.title}” just sold out.`)
      await tx`update products set stock = ${next}, updated_at = now() where id = ${p.id}`
    }
  }
}

