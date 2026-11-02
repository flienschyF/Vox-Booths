import { useEffect, useMemo, useState } from 'react'
import { api } from './api'
import { useCart } from './state'

export function useQuote(destination: any = {}) {
  const cart = useCart()
  const body = useMemo(() => JSON.stringify({ items: cart.payload, delivery: cart.delivery, destination }), [cart.payload, cart.delivery, destination.state])
  const [st, setSt] = useState<{ quote: any; error: any; loading: boolean }>({ quote: null, error: null, loading: true })
  useEffect(() => {
    let alive = true
    if (!cart.items.length) { setSt({ quote: null, error: null, loading: false }); return }
    setSt((x) => ({ ...x, loading: true }))
    api.quote(JSON.parse(body)).then((quote) => alive && setSt({ quote, error: null, loading: false })).catch((error) => alive && setSt({ quote: null, error, loading: false }))
    return () => { alive = false }
  }, [body])
  return st
}
