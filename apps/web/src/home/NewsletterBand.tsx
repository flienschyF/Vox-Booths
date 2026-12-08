'use client'
import { useState, type FormEvent } from 'react'
import { isEmail } from '../lib/format'
import { pillPrimary } from './ui'

/** There is no newsletter API yet: the form validates and confirms, and sends nothing. */
export function NewsletterBand() {
  const [email, setEmail] = useState('')
  const [msg, setMsg] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setMsg(isEmail(email.trim()) ? 'Bazaar Day emails open soon. Nothing was saved yet, so please check back.' : 'Enter a valid email address.')
  }
  return <section aria-labelledby="newsletter-title" className="bg-cream">
    <div className="vb-shell grid gap-5 py-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-center md:py-14">
      <div>
        <h2 id="newsletter-title" className="m-0 font-display text-[26px] font-normal leading-tight text-ink md:text-[34px]">Never miss a Bazaar Day</h2>
        <p className="m-0 mt-2 text-[15px] text-ink-2">Dates, new makers and live sessions, once a month.</p>
      </div>
      <form onSubmit={submit} noValidate className="flex flex-col gap-3 sm:flex-row">
        <label htmlFor="newsletter-email" className="vb-sr-only">Email address</label>
        <input id="newsletter-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com"
          className="min-h-12 min-w-0 flex-1 rounded-full border border-ink/30 bg-white px-5 text-[16px] text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vb-blue" />
        <button type="submit" className={'btn-reset min-h-12 ' + pillPrimary}>Sign up</button>
      </form>
      <p role="status" className="m-0 text-[14px] text-ink-2 md:col-start-2">{msg}</p>
    </div>
  </section>
}
