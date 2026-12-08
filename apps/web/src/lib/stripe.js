'use client'
// Loads Stripe.js from Stripe's CDN (required by Stripe for PCI compliance; it must not be
// bundled). Card data is entered into Stripe's iframe and never touches VoxBooths code.
import { config } from '../config'
import { hasSecurePaymentCrypto, SecureContextRequiredError } from './secureRandom'

let promise = null
export function loadStripe() {
  if (!hasSecurePaymentCrypto()) return Promise.reject(new SecureContextRequiredError())
  if (!config.stripePublishableKey) return Promise.reject(new Error('Secure payment is temporarily unavailable. Try resuming this order later.'))
  promise ||= new Promise((resolve, reject) => {
    if (window.Stripe) return resolve(window.Stripe(config.stripePublishableKey))
    const s = document.createElement('script')
    s.src = 'https://js.stripe.com/v3/'
    s.onload = () => resolve(window.Stripe(config.stripePublishableKey))
    s.onerror = () => { promise = null; reject(new Error('Could not load the secure payment form. Check your connection.')) }
    document.head.appendChild(s)
  })
  return promise
}
