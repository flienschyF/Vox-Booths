// Only a digest and a random key are persisted. Contact details, order access keys and
// payment client secrets never enter this record. The API remains the duplicate-order authority.
import { checkoutStorage, storageUnavailable } from './checkoutStorage'
import { hasSecurePaymentCrypto, secureRandomUUID, SecureContextRequiredError } from './secureRandom'
const STORAGE_KEY = 'voxbazaar-checkout-intent-v1'
type RecordValue = { fingerprint: string; key: string; generation?: number }
type Phase = 'idle' | 'submitting' | 'error' | 'success'
type Options = {
  create: (body: any, key: string, recoveryOnly?: boolean) => Promise<any>
  storage?: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null
  exclusive?: <T>(run: () => Promise<T>) => Promise<T>
  randomKey?: () => string
}
const canonical = (value: any): any => Array.isArray(value) ? value.map(canonical)
  : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value
const digest = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), b => b.toString(16).padStart(2, '0')).join('')
const browserStorage = () => checkoutStorage
const browserExclusive = async <T>(run: () => Promise<T>): Promise<T> => {
  if (typeof window === 'undefined') return run() // isolated Node tests inject their storage
  if (!navigator.locks?.request) throw Object.assign(new Error('Update your browser to use secure checkout, then try again.'), { code: 'CHECKOUT_BROWSER_UNSUPPORTED' })
  return await navigator.locks.request(STORAGE_KEY, run)
}

export function createCheckoutSubmission({ create, storage = browserStorage, exclusive = browserExclusive, randomKey = secureRandomUUID }: Options) {
  let record: RecordValue | null = null
  let active: { intent: string; promise: Promise<any> } | null = null
  let completed: { intent: string; result: any } | null = null
  let restarting: Promise<boolean> | null = null
  let phase: Phase = 'idle'
  let lastError: any = null

  async function keyFor(intent: string) {
    const fingerprint = await digest(intent)
    const storageKey = `${STORAGE_KEY}:${fingerprint}`
    return exclusive(async () => {
      let saved: RecordValue | null = null
      try { saved = JSON.parse(storage()?.getItem(storageKey) || 'null') } catch (error: any) { if (error?.code === 'CHECKOUT_STORAGE_UNAVAILABLE') throw error }
      if (saved?.fingerprint === fingerprint && typeof saved.key === 'string' && /^[A-Za-z0-9_-]{32,128}$/.test(saved.key)) {
        if (record?.fingerprint === fingerprint && record.key !== saved.key && (record.generation || 0) === (saved.generation || 0)) throw storageUnavailable()
        if (record?.fingerprint !== fingerprint || (saved.generation || 0) > (record.generation || 0)) record = saved
      }
      if (record?.fingerprint !== fingerprint) record = { fingerprint, key: randomKey(), generation: 0 }
      const store = storage()
      try {
        if (!store) throw storageUnavailable()
        store.setItem(storageKey, JSON.stringify(record))
        if (JSON.parse(store.getItem(storageKey) || 'null')?.key !== record!.key) throw storageUnavailable()
      } catch { throw storageUnavailable() } // no POST without a durable retry key
      return record!.key
    })
  }

  return {
    getState: () => ({ phase, error: lastError }),
    submit(body: any, scope: string, recoveryOnly = false) {
      if (restarting) return Promise.reject(new Error('The checkout is restarting. Please wait.'))
      // Capture before any await: callers cannot mutate the body while hashing or waiting for a lock.
      const snapshot = JSON.parse(JSON.stringify(body))
      const intent = JSON.stringify(canonical({ scope, body: snapshot }))
      if (active) {
        if (active.intent === intent) return active.promise
        return Promise.reject(new Error('A checkout is already being submitted. Wait for it to finish.'))
      }
      if (completed?.intent === intent) return Promise.resolve(completed.result)
      phase = 'submitting'; lastError = null; completed = null
      const promise = Promise.resolve().then(async () => {
        try {
          if (!hasSecurePaymentCrypto()) throw new SecureContextRequiredError()
          const result = await create(snapshot, await keyFor(intent), recoveryOnly)
          // An incomplete response has an uncertain outcome. Keep the key for the next retry.
          if (!result?.order?.id || !result.accessKey || !result.payment?.mode ||
              (result.payment.mode === 'stripe' && result.order.payment?.status !== 'paid' && result.payment.status !== 'processing' && !result.payment.clientSecret))
            throw new Error('The checkout response could not be confirmed. Retry to recover the same order.')
          completed = { intent, result }; phase = 'success'
          return result
        } catch (error) { phase = 'error'; lastError = error; throw error }
        finally { active = null }
      })
      active = { intent, promise }
      return promise
    },
    restartExpired(): Promise<boolean> {
      // Only a definitive server expiry allows an unchanged basket to become a new order.
      if (restarting) return restarting
      if (active || lastError?.code !== 'CHECKOUT_EXPIRED') return Promise.resolve(false)
      restarting = exclusive(async () => {
        let saved: RecordValue | null = null
        const storageKey = `${STORAGE_KEY}:${record?.fingerprint}`
        try { saved = JSON.parse(storage()?.getItem(storageKey) || 'null') } catch (error: any) { if (error?.code === 'CHECKOUT_STORAGE_UNAVAILABLE') throw error }
        if (record) {
          const previous = record
          record = saved?.fingerprint === record.fingerprint && (saved.generation || 0) > (record.generation || 0) && typeof saved.key === 'string' && /^[A-Za-z0-9_-]{32,128}$/.test(saved.key)
            ? saved : { ...record, key: randomKey(), generation: (record.generation || 0) + 1 }
          const store = storage()
          try {
            if (!store) throw storageUnavailable()
            store.setItem(storageKey, JSON.stringify(record))
            if (JSON.parse(store.getItem(storageKey) || 'null')?.key !== record.key) throw storageUnavailable()
          } catch (error) { record = previous; throw error }
        }
      }).then(() => {
        completed = null; lastError = null; phase = 'idle'
        return true
      }).finally(() => { restarting = null })
      return restarting
    },
  }
}
