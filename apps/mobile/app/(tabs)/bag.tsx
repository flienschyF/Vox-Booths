import { Pressable, Text, View } from 'react-native'
import { router } from 'expo-router'
import { formatCents, processingLabel } from '@voxbazaar/shared'
import { api } from '../../src/api'
import { useCart } from '../../src/state'
import { useQuote } from '../../src/useQuote'
import { Screen, Card, H2, Muted, Button, Photo, Loading, ErrorView, Empty, Alert, C, s } from '../../src/ui'

export default function Bag() {
  const cart = useCart()
  const { quote, error, loading } = useQuote()
  if (!cart.items.length) return <Screen><Empty title="Your bag is empty" body="Discover handmade goods from independent makers." action={<Button title="Shop All" onPress={() => router.push('/browse')} />} /></Screen>
  if (loading && !quote) return <Screen><Loading /></Screen>
  if (error) return <Screen><ErrorView error={error} /></Screen>
  const keyOf = (l: any) => [l.productId, l.variant || '', (l.personalization || '').trim()].join('|')
  return <View style={{ flex: 1 }}>
    <Screen>
      {quote.shops.length > 1 && <Muted>You’re buying from {quote.shops.length} independent makers. One checkout; each maker ships their part.</Muted>}
      {quote.errors.length > 0 && <Alert message={quote.errors[0].message} />}
      {quote.shops.map((g: any) => <Card key={g.shopId}>
        <Pressable onPress={() => router.push(`/shop/${g.shop.slug}`)}><Text style={{ fontWeight: '800', fontSize: 15 }}>{g.shop.name}</Text></Pressable>
        <Muted>{g.shop.city}, {g.shop.state} · Ready in {processingLabel(g.processingDays)}</Muted>
        {g.items.map((l: any) => { const k = keyOf(l); return <View key={k} style={[s.row, { alignItems: 'flex-start' }]}>
          <Photo uri={l.image} style={{ width: 64, height: 64, borderRadius: 10 }} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ fontWeight: '700' }}>{l.title}</Text>
            <Muted>{[l.variant && `${l.variantName}: ${l.variant}`, l.personalization && `“${l.personalization}”`].filter(Boolean).join(' · ')}</Muted>
            <View style={s.row}>
              <Button small variant="outline" title="−" onPress={() => cart.setQuantity(k, l.quantity - 1)} />
              <Text style={{ fontWeight: '700', minWidth: 20, textAlign: 'center' }}>{l.quantity}</Text>
              <Button small variant="outline" title="+" onPress={() => cart.setQuantity(k, l.quantity + 1)} />
              <Button small variant="ghost" title="Remove" onPress={() => cart.remove(k)} />
            </View>
          </View>
          <Text style={{ fontWeight: '800' }}>{formatCents(l.lineCents)}</Text>
        </View> })}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable onPress={() => cart.setDelivery(g.shopId, 'ship')} style={[deliv, g.delivery === 'ship' && delivOn]}><Text style={{ fontWeight: '700' }}>Ship to me</Text><Muted>{g.shippingCents === 0 && g.delivery === 'ship' ? 'Free' : formatCents(g.flatRateCents)}</Muted></Pressable>
          {g.pickupAvailable && <Pressable onPress={() => cart.setDelivery(g.shopId, 'pickup')} style={[deliv, g.delivery === 'pickup' && delivOn]}><Text style={{ fontWeight: '700' }}>Pickup in {g.shop.city}</Text><Muted>Free</Muted></Pressable>}
        </View>
      </Card>)}
      <Card>
        <View style={[s.row, { justifyContent: 'space-between' }]}><Muted>Items</Muted><Text style={{ fontWeight: '700' }}>{formatCents(quote.itemsCents)}</Text></View>
        <View style={[s.row, { justifyContent: 'space-between' }]}><Muted>Shipping</Muted><Text style={{ fontWeight: '700' }}>{quote.shippingCents ? formatCents(quote.shippingCents) : 'Free'}</Text></View>
        <Muted>Sales tax is calculated at checkout.</Muted>
      </Card>
      <View style={{ height: 70 }} />
    </Screen>
    <View style={[s.bottomBar, { paddingBottom: 14 }]}>
      <View style={{ flex: 1 }}><Text style={{ fontSize: 18, fontWeight: '800' }}>{formatCents(quote.itemsCents + quote.shippingCents)}</Text><Muted>Subtotal</Muted></View>
      <Button title="Checkout" disabled={quote.errors.length > 0} onPress={() => router.push('/checkout')} />
    </View>
  </View>
}
const deliv = { flex: 1, borderWidth: 1, borderColor: '#D4DBE5', borderRadius: 12, padding: 10, gap: 2 } as const
const delivOn = { borderColor: C.blue, backgroundColor: '#F2F6FF' } as const
