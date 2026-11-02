import { useState } from 'react'
import { Text, View } from 'react-native'
import { router } from 'expo-router'
import { useStripe } from '@stripe/stripe-react-native'
import { formatCents, US_STATES } from '@voxbazaar/shared'
import { api, fieldErrors } from '../src/api'
import { useCart, useSession } from '../src/state'
import { useQuote } from '../src/useQuote'
import { Screen, Card, H2, Muted, Field, Button, Alert, Loading, ErrorView, s } from '../src/ui'

export default function Checkout() {
  const cart = useCart(), { user } = useSession()
  const { initPaymentSheet, presentPaymentSheet } = useStripe()
  const [f, setF] = useState({ email: user?.email || '', fullName: user?.fullName || '', phone: '', line1: '', line2: '', city: '', state: '', zip: '' })
  const [st, setSt] = useState<any>({})
  const { quote, error, loading } = useQuote({ state: US_STATES[f.state] ? f.state : undefined })
  const set = (k: string) => (v: string) => setF((x) => ({ ...x, [k]: k === 'state' ? v.toUpperCase() : v }))
  const errs = fieldErrors(st.error)
  if (!cart.items.length) return <Screen><Muted>Your bag is empty.</Muted></Screen>
  if (loading && !quote) return <Screen><Loading /></Screen>
  if (error) return <Screen><ErrorView error={error} /></Screen>
  const needsAddress = quote.shops.some((g: any) => g.delivery === 'ship')

  const place = async () => {
    setSt({ busy: true })
    try {
      const { order, accessKey, payment } = await api.orders.create({
        items: cart.payload, delivery: cart.delivery,
        contact: { email: f.email, fullName: f.fullName, phone: f.phone },
        address: needsAddress ? { line1: f.line1, line2: f.line2, city: f.city, state: f.state, zip: f.zip } : { state: f.state, zip: f.zip },
      })
      cart.clear()
      if (payment?.clientSecret) {
        const init = await initPaymentSheet({ merchantDisplayName: 'VoxBazaar', paymentIntentClientSecret: payment.clientSecret, defaultBillingDetails: { name: f.fullName, email: f.email },
          applePay: { merchantCountryCode: 'US' }, googlePay: { merchantCountryCode: 'US', testEnv: __DEV__ }, returnURL: 'voxbazaar://stripe-redirect' })
        if (init.error) throw new Error(init.error.message)
        const result = await presentPaymentSheet()
        if (result.error) { setSt({ error: { message: `Payment not completed: ${result.error.message}. Your order ${order.id} is reserved; open it from Account to try again.` } }); return }
      }
      router.replace({ pathname: '/order/[id]', params: { id: order.id, key: accessKey, placed: '1' } })
    } catch (e) { setSt({ error: e }) }
  }
  return <Screen>
    {st.error && <Alert message={Object.keys(errs).length ? 'Please check the highlighted fields.' : st.error.message} />}
    <Card>
      <H2>Contact</H2>
      <Field label="Email" value={f.email} onChangeText={set('email')} autoCapitalize="none" keyboardType="email-address" autoComplete="email" error={errs.email} />
      <Field label="Full name" value={f.fullName} onChangeText={set('fullName')} autoComplete="name" error={errs.fullName} />
      <Field label="Phone (optional)" value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" autoComplete="tel" />
    </Card>
    <Card>
      <H2>{needsAddress ? 'Shipping address' : 'Billing location'}</H2>
      {needsAddress && <><Field label="Street address" value={f.line1} onChangeText={set('line1')} autoComplete="street-address" error={errs.line1} />
        <Field label="Apartment, suite (optional)" value={f.line2} onChangeText={set('line2')} />
        <Field label="City" value={f.city} onChangeText={set('city')} error={errs.city} /></>}
      <View style={s.row}>
        <View style={{ flex: 1 }}><Field label="State (e.g. VA)" value={f.state} onChangeText={set('state')} maxLength={2} autoCapitalize="characters" error={errs.state} /></View>
        <View style={{ flex: 1 }}><Field label="ZIP code" value={f.zip} onChangeText={set('zip')} keyboardType="number-pad" maxLength={10} error={errs.zip} /></View>
      </View>
    </Card>
    <Card>
      {quote.shops.map((g: any) => <View key={g.shopId} style={[s.row, { justifyContent: 'space-between' }]}><Muted>{g.shop.name} · {g.delivery === 'pickup' ? 'Pickup' : 'Ship'}</Muted><Text style={{ fontWeight: '700' }}>{formatCents(g.subtotalCents + g.shippingCents)}</Text></View>)}
      <View style={[s.row, { justifyContent: 'space-between' }]}><Muted>Sales tax</Muted><Text style={{ fontWeight: '700' }}>{quote.taxEstimated ? 'Enter your state' : formatCents(quote.taxCents)}</Text></View>
      <View style={[s.row, { justifyContent: 'space-between' }]}><Text style={{ fontWeight: '800', fontSize: 16 }}>Total</Text><Text style={{ fontWeight: '800', fontSize: 20 }}>{formatCents(quote.totalCents)}</Text></View>
    </Card>
    <Button title={`Place order · ${formatCents(quote.totalCents)}`} onPress={place} busy={st.busy} />
    <Muted>Payments are processed securely by Stripe (card, Apple Pay, Google Pay). Covered by the VoxBazaar Buyer Promise.</Muted>
  </Screen>
}
