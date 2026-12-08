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
  return <section aria-labelledby="newsletter-title" className="mx-auto mb-7 mt-4 max-w-[1240px] px-4 md:mb-16 md:mt-0 md:px-6">
    <div className="flex flex-col rounded-[14px] border border-line-warm p-5 md:flex-row md:flex-wrap md:items-center md:justify-between md:gap-6 md:rounded-2xl md:px-10 md:py-8">
      <div className="md:flex-[1_1_360px]">
        <h2 id="newsletter-title" className="m-0 font-display text-[22px] font-normal text-navy md:text-[28px]">Never miss a Bazaar Day</h2>
        <p className="m-0 mt-1.5 hidden text-[15px] text-[#3D372F] md:block">One email before each market day. Unsubscribe anytime.</p>
      </div>
      <form onSubmit={submit} noValidate className="mt-3 flex flex-col gap-2 md:mt-0 md:flex-[1_1_380px] md:flex-row">
        <label htmlFor="newsletter-email" className="vb-sr-only">Email address</label>
        <input id="newsletter-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Your email"
          className="min-h-12 min-w-0 flex-1 rounded-full border border-[#DDD6CC] bg-white px-4 text-[16px] text-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vb-blue md:text-[14px]" />
        <button type="submit" className={'btn-reset min-h-12 md:px-6 ' + pillPrimary}>Remind me</button>
      </form>
      <p role="status" className="m-0 w-full text-[14px] text-ink-2 empty:hidden max-md:mt-2">{msg}</p>
    </div>
  </section>
}
