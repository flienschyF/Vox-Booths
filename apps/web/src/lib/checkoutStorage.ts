// A session copy preserves retries when localStorage is blocked. Never store a PaymentIntent client secret here.
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
export const storageUnavailable = () => Object.assign(new Error('Your browser could not save checkout retry information. Enable site storage and try again.'), { code: 'CHECKOUT_STORAGE_UNAVAILABLE' })
export function createCheckoutStorage(local: () => Store, session: () => Store): Store {
  const usable = (factory: () => Store) => {
    try { const store = factory(), probe = 'voxbazaar-checkout-storage-probe'; store.setItem(probe, '1'); store.removeItem(probe); return store } catch { return null }
  }
  return {
    getItem(key) {
      const read = (store: Store | null) => { try { return store?.getItem(key) ?? null } catch { return null } }
      const primary = read(usable(local)), backup = read(usable(session))
      if (!key.startsWith('voxbazaar-checkout-intent-v1:')) return primary ?? backup
      const parse = (raw: string | null) => {
        try {
          const value = JSON.parse(raw || 'null')
          return value?.fingerprint === key.split(':').at(-1) && typeof value.key === 'string' && /^[A-Za-z0-9_-]{32,128}$/.test(value.key)
            ? { value, raw, generation: Number.isSafeInteger(value.generation) && value.generation >= 0 ? value.generation : 0 } : null
        } catch { return null }
      }
      const a = parse(primary), b = parse(backup)
      if (a && b && a.generation === b.generation && a.value.key !== b.value.key) throw storageUnavailable()
      if (!a) return b?.raw ?? null
      if (!b) return a.raw
      return b.generation > a.generation ? b.raw : a.raw
    },
    setItem(key, value) {
      const primary = usable(local), backup = usable(session)
      let saved = false
      try { if (primary) { primary.setItem(key, value); saved = true } } catch {}
      if (key.startsWith('voxbazaar-checkout-intent-v1:') && !saved) {
        // Tab-local storage may recover a previously shared key, but cannot coordinate a NEW key with other tabs.
        let previous: any = null, incoming: any = null
        try { previous = JSON.parse(backup?.getItem(key) || 'null'); incoming = JSON.parse(value) } catch {}
        if (!previous || previous.fingerprint !== incoming?.fingerprint || previous.key !== incoming.key ||
            (previous.generation || 0) !== (incoming.generation || 0)) throw storageUnavailable()
      }
      try { if (backup) { backup.setItem(key, value); saved = true } } catch {}
      if (!saved) throw storageUnavailable()
    },
    removeItem(key) { for (const store of [usable(local), usable(session)]) { try { store?.removeItem(key) } catch {} } },
  }
}
export const checkoutStorage = createCheckoutStorage(() => localStorage, () => sessionStorage)
