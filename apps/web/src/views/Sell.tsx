'use client'
import { useState, type FormEvent, type InputHTMLAttributes } from 'react'
import { ArrowRight, BadgeCheck, CheckCircle2, Store } from 'lucide-react'
import { api } from '../api'
import { useSession } from '../state/session'
import { fieldErrors } from '../lib/useResource'
import { FieldError, FormAlert } from '../components/ui'
import { slugify } from '../lib/format'
import { config } from '../config'
import { href, navigate } from '../lib/router'
import { US_STATES, cityLooksLikeState, CITY_NOT_STATE_MESSAGE } from '@voxbazaar/shared'
import { firstStepWithError, sellStepFields } from '../lib/sellSteps'
import { boothAddress, useSiteOrigin } from '../lib/origin'

const PROMISES = ['Open your booth in minutes.', 'No technical skills required.', 'Your own branded storefront.', 'Sell to customers across the United States.', 'Manage products, orders, and payments from one simple dashboard.']
// The one plan a seller can choose today. Paid tiers are not listed, with or without a price, until they can be
// bought: advertising a tier that cannot be purchased only makes the page look unfinished. The waitlist note below
// the plan is what replaces them.
const PLAN = { name: 'Starter Booth', price: '$0', text: 'Basic storefront, product photos and videos, order management, standard marketplace visibility.' }
const MAKES = ['Jewelry & accessories', 'Home & living', 'Kitchen & dining', 'Art & decor', 'Personalized gifts', 'Clothing', 'Skincare & bath', 'Vintage & collectibles']

export function SellPage() {
  const { user, setUser } = useSession()
  const [form, setForm] = useState({ shopName: '', category: '', city: '', state: '', fullName: '', email: '', password: '' })
  const [agree, setAgree] = useState(false), [error, setError] = useState<any>(null), [busy, setBusy] = useState(false)
  // Checks the form can make on its own, so the seller is told before a request goes out. The API applies the same
  // rules server-side; these only save a round trip.
  const [localErrs, setLocalErrs] = useState<Record<string, string>>({})
  type Field = keyof typeof form
  const set = (k: Field, v: string) => {
    setForm((f) => ({ ...f, [k]: v }))
    setLocalErrs(({ [k]: _cleared, ...rest }) => rest)
  }
  const errs: Record<string, string> = { ...fieldErrors(error), ...localErrs }
  const alreadySeller = user && user.role !== 'buyer'
  // Two visual steps over one request: the API takes the whole application at once (and needs the account fields
  // with it), so step 1 only gates and step 2 submits.
  const [step, setStep] = useState(1)
  const siteOrigin = useSiteOrigin()

  /** Step 1 → 2. Only the shape the form can judge on its own; the API re-checks everything. */
  const next = () => {
    const bad: Record<string, string> = {}
    if (form.shopName.trim().length < 3) bad.shopName = 'Shop name must be at least 3 characters'
    if (!user) {
      if (!form.fullName.trim()) bad.fullName = 'Enter your name'
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) bad.email = 'Enter a valid email'
      if (!/^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(form.password)) bad.password = 'At least 8 characters with a letter and a number'
    }
    setLocalErrs(bad)
    if (!Object.keys(bad).length) setStep(2)
  }

  /** Step 2 → 1, dropping step 2's own messages so they do not sit there while step 1 is being edited. */
  const back = () => {
    setLocalErrs((current) => Object.fromEntries(Object.entries(current).filter(([f]) => !sellStepFields(2).includes(f))))
    setStep(1)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError(null)
    const bad: Record<string, string> = {}
    if (cityLooksLikeState(form.city)) bad.city = CITY_NOT_STATE_MESSAGE
    setLocalErrs(bad)
    if (Object.keys(bad).length) return
    if (!agree) return setError({ message: 'Please accept the Seller Policy to continue.' })
    setBusy(true)
    try { const res = await api.seller.apply(form); setUser(res.user); navigate('/studio?welcome=1') }
    catch (err) {
      setError(err)
      // Send the seller back to the step that can show what the API objected to.
      const target = firstStepWithError(fieldErrors(err))
      if (target) setStep(target)
    } finally { setBusy(false) }
  }
  const input = (k: Field, label: string, props: InputHTMLAttributes<HTMLInputElement> = {}) => <label>{label}<input value={form[k]} onChange={(e) => set(k, e.target.value)} aria-invalid={!!errs[k]} {...props} /><FieldError message={errs[k]} /></label>

  return <div className="vb-container vb-page vb-sell-page">
    <div className="vb-sell-grid">
      <div>
        <span className="vb-eyebrow">Open Your Shop</span>
        <h1 className="vb-sell-title">Your Business. Your Booth. <em>Your Marketplace.</em></h1>
        <p className="vb-sell-lead">A branded storefront of your own at {boothAddress(siteOrigin, 'your-name')}, plus a place in the VoxBazaar marketplace. No website to build, no technical skills required.</p>
        <ol className="vb-promise-list">{PROMISES.map((p, i) => <li key={p}><span>{String(i + 1).padStart(2, '0')}</span>{p}</li>)}</ol>
        <h2 className="vb-subhead">Booth plans</h2>
        <div className="vb-plan-grid"><div className="vb-plan"><b>{PLAN.name}</b><strong>{PLAN.price}</strong><p>{PLAN.text}</p></div></div>
        <p className="vb-commerce-muted">Pro tools coming soon — <a href={href('/help/seller-policy')}>join the waitlist</a> and we will let you know when advanced analytics, discount codes and storefront customization are ready.</p>
        <p className="vb-commerce-muted">A small platform fee applies to successful sales, in addition to payment processing. Payouts go directly to your bank through Stripe.</p>
        <div className="vb-founding" id="founding"><BadgeCheck size={22} /><div><b>VoxBazaar Founding Makers</b><p>The first 100 qualified sellers in our Northern Virginia pilot get free shop setup, a Founding Maker badge, onboarding help and featured placement at launch. Any further pilot benefits will be confirmed before launch.</p></div></div>
      </div>

      <aside className="vb-form-panel vb-sell-form">
        {alreadySeller ? <div className="vb-message vb-message-flat"><Store size={34} /><h2>You already have a shop</h2><p>Manage products, orders and payouts in your dashboard.</p><a className="vb-button" href={href(user.role === 'admin' ? '/admin' : '/studio')}>Go to dashboard <ArrowRight size={17} /></a></div> :
          <form onSubmit={submit} noValidate>
            <h2>Start your shop</h2>
            <p className="vb-commerce-muted" role="status">Step {step} of 2 — {step === 1 ? 'your shop name and account' : 'where you are and what you make'}</p>
            <FormAlert error={error && !Object.keys(errs).length ? error : null} />
            {step === 1 ? <>
              {input('shopName', 'Shop name', { placeholder: 'Handmade by Anna', maxLength: 60 })}
              <p className="vb-slug-preview">Your booth address: <b>{boothAddress(siteOrigin, slugify(form.shopName))}</b></p>
              {!user && <>
                <h3 className="vb-form-section">Your account</h3>
                {input('fullName', 'Your name', { autoComplete: 'name' })}
                {input('email', 'Email', { type: 'email', autoComplete: 'email' })}
                {input('password', 'Password', { type: 'password', autoComplete: 'new-password' })}
                <small className="vb-commerce-muted">Already on VoxBazaar? <a href={href('/login?next=/sell')}>Sign in first</a>.</small>
              </>}
              <button className="vb-button" type="button" onClick={next}>Continue <ArrowRight size={17} /></button>
            </> : <>
              <label>What do you make?<select value={form.category} onChange={(e) => set('category', e.target.value)} aria-invalid={!!errs.category}><option value="">Choose one</option>{MAKES.map((m) => <option key={m}>{m}</option>)}</select><FieldError message={errs.category} /></label>
              <div className="vb-two">
                {input('city', 'City', { autoComplete: 'address-level2' })}
                <label>State<select value={form.state} onChange={(e) => set('state', e.target.value)} aria-invalid={!!errs.state}><option value="">Select</option>{Object.entries(US_STATES).map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select><FieldError message={errs.state} /></label>
              </div>
              <div className="vb-form-note">VoxBazaar is open to US-based sellers at launch. Food products aren’t accepted yet. Your home address is never shown publicly; buyers only see your city and state.</div>
              <label className="vb-check-row"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> I agree to the <a href={href('/help/seller-policy')}>Seller Policy</a> and <a href={href('/help/prohibited-items')}>Prohibited Items Policy</a>.</label>
              <div className="vb-two">
                <button className="vb-outline-button" type="button" onClick={back}>Back</button>
                <button className="vb-button" type="submit" disabled={busy}>{busy ? 'Creating your shop…' : 'Open Your Shop'}</button>
              </div>
              <p className="vb-next-steps"><CheckCircle2 size={15} /> Next: verify your identity, connect payouts and add your first products.</p>
            </>}
          </form>}
      </aside>
    </div>
  </div>
}
