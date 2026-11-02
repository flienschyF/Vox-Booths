import { useState } from 'react'
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native'
import { Stack, router, useLocalSearchParams } from 'expo-router'
import { formatCents, processingLabel, arrivalWindow } from '@voxbazaar/shared'
import { api, fieldErrors } from '../../src/api'
import { useCart, useLoad, useSession } from '../../src/state'
import { Grid } from '../../src/ProductTile'
import { Screen, Card, H1, H2, Muted, Field, Button, Chip, Photo, Price, Stars, Verified, Badge, Alert, Loading, ErrorView, BottomBar, C, s } from '../../src/ui'

export default function ProductScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>()
  const res = useLoad(() => api.catalog.product(slug), [slug])
  if (res.loading) return <Screen><Loading /></Screen>
  if (res.error) return <Screen><ErrorView error={res.error} onRetry={res.reload} /></Screen>
  return <ProductView key={res.data.product.id} {...res.data} />
}

function ProductView({ product: p, shop, more, reviews }: any) {
  const { width } = useWindowDimensions()
  const cart = useCart(), { user } = useSession()
  const [variant, setVariant] = useState((p.variants?.options.find((o: any) => o.stock !== 0) || p.variants?.options[0])?.label || null)
  const [pers, setPers] = useState(''), [qty, setQty] = useState(1), [msg, setMsg] = useState(''), [added, setAdded] = useState(false)
  const [ask, setAsk] = useState({ body: '', email: '' }), [askState, setAskState] = useState<any>({})
  const opt = p.variants?.options.find((o: any) => o.label === variant)
  const unit = opt?.priceCents ?? p.salePriceCents ?? p.priceCents
  const available = opt && opt.stock != null ? opt.stock : p.stock
  const soldOut = available === 0
  const proc = p.processingDays || shop.shipping.processingDays
  const add = () => {
    setMsg('')
    if (p.personalization?.required && !pers.trim()) return setMsg('Add your personalization first.')
    cart.add({ productId: p.id, slug: p.slug, title: p.title, image: p.images[0] || '', variant, personalization: pers.trim() || null, quantity: qty })
    setAdded(true)
  }
  const send = async () => {
    setAskState({ busy: true })
    try { await api.messages.send({ shopId: shop.id, productId: p.id, body: ask.body, email: ask.email }); setAskState({ sent: true }); setAsk({ body: '', email: '' }) } catch (error) { setAskState({ error }) }
  }
  return <View style={{ flex: 1 }}>
    <Stack.Screen options={{ title: shop.name }} />
    <Screen padded={false}>
      <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}>
        {(p.images.length ? p.images : ['']).map((u: string, i: number) => <Photo key={i} uri={u} style={{ width, height: width }} />)}
      </ScrollView>
      <View style={{ padding: 16, gap: 12 }}>
        <Pressable onPress={() => router.push(`/shop/${shop.slug}`)} style={s.row}>
          <Photo uri={shop.logo} style={{ width: 36, height: 36, borderRadius: 18 }} />
          <View><Text style={{ fontWeight: '700' }}>{shop.name}</Text><Muted>{shop.city}, {shop.state}{shop.founding ? ' · Founding Maker' : ''}</Muted></View>
        </Pressable>
        {shop.verified && <Verified />}
        <H1>{p.title}</H1>
        {p.ratingCount > 0 && <Stars value={p.ratingAvg} count={p.ratingCount} />}
        <Price cents={unit * qty} was={p.salePriceCents != null && !opt?.priceCents ? p.priceCents * qty : null} />
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          <Badge label={p.tags.includes('vintage') ? 'Vintage' : 'Handmade'} />
          {p.personalization && <Badge label="Personalizable" />}
          {soldOut ? <Badge tone="warn" label="Sold out" /> : available != null && available <= 3 && <Badge tone="warn" label={`Only ${available} left`} />}
        </View>
        {p.variants && <View style={{ gap: 8 }}><Text style={{ fontWeight: '700' }}>{p.variants.name}: {variant}</Text>
          <View style={[s.row, { flexWrap: 'wrap' }]}>{p.variants.options.map((o: any) => <Chip key={o.label} label={o.label + (o.priceCents ? ` · ${formatCents(o.priceCents)}` : '') + (o.stock === 0 ? ' · Sold out' : '')} selected={variant === o.label} disabled={o.stock === 0} onPress={() => { setVariant(o.label); setQty(1) }} />)}</View></View>}
        {p.personalization && <Field label={`Personalization${p.personalization.required ? ' (required)' : ' (optional)'}`} value={pers} onChangeText={setPers} maxLength={p.personalization.maxLength} placeholder={p.personalization.label} />}
        <View style={s.row}><Button small variant="outline" title="−" onPress={() => setQty(Math.max(1, qty - 1))} /><Text style={{ fontWeight: '700', minWidth: 24, textAlign: 'center' }}>{qty}</Text><Button small variant="outline" title="+" onPress={() => setQty(Math.min(available ?? 10, qty + 1, 10))} /></View>
        {!!msg && <Alert message={msg} />}
        {added && <Alert tone="success" message="Added to your bag." />}
        <Card>
          <Text style={{ fontWeight: '700' }}>Ready to ship in {processingLabel(proc)}</Text>
          {!soldOut && <Muted>Estimated arrival {arrivalWindow(proc)}</Muted>}
          <Muted>{shop.shipping.flatRateCents === 0 ? 'Free shipping' : `${formatCents(shop.shipping.flatRateCents)} shipping per order from this shop${shop.shipping.freeOverCents != null ? `, free over ${formatCents(shop.shipping.freeOverCents)}` : ''}`}{shop.shipping.pickup ? ` · Free pickup in ${shop.city}` : ''}</Muted>
          <Muted>VoxBazaar Buyer Promise: if your order doesn’t arrive or isn’t as described, we’ll help make it right.</Muted>
        </Card>
        <H2>About this item</H2>
        <Muted>{p.description}</Muted>
        {!!p.materials && <Muted>Materials: {p.materials}</Muted>}
        <H2>Reviews{p.ratingCount ? ` (${p.ratingCount})` : ''}</H2>
        {reviews.length ? reviews.map((r: any) => <Card key={r.id}><Stars value={r.rating} /><Text style={{ fontWeight: '700' }}>{r.authorName} <Text style={{ color: C.muted, fontWeight: '400' }}>· Verified purchase</Text></Text>{!!r.body && <Muted>{r.body}</Muted>}{r.reply && <Muted style={{ fontStyle: 'italic' }}>Maker: {r.reply}</Muted>}</Card>)
          : <Muted>No reviews yet. Buyers can review after delivery.</Muted>}
        <Card>
          <H2>Ask the maker</H2>
          {askState.sent ? <Alert tone="success" message="Message sent. The maker will reply in Messages." /> : <>
            {!user && <Field label="Your email" value={ask.email} onChangeText={(v) => setAsk({ ...ask, email: v })} autoCapitalize="none" keyboardType="email-address" error={fieldErrors(askState.error).email} />}
            <Field label="Message" multiline value={ask.body} onChangeText={(v) => setAsk({ ...ask, body: v })} error={fieldErrors(askState.error).body} />
            <Button variant="outline" title="Send message" onPress={send} busy={askState.busy} />
          </>}
        </Card>
        {more.length > 0 && <><H2>More from {shop.name}</H2><Grid items={more} /></>}
        <View style={{ height: 80 }} />
      </View>
    </Screen>
    <BottomBar>
      <View style={{ flex: 1 }}><Text style={{ fontSize: 18, fontWeight: '800' }}>{formatCents(unit)}</Text><Muted>{soldOut ? 'Sold out' : variant || processingLabel(proc)}</Muted></View>
      {added ? <Button title="View bag" variant="outline" onPress={() => router.push('/bag')} /> : <Button title={soldOut ? 'Sold out' : 'Add to bag'} disabled={soldOut} onPress={add} />}
    </BottomBar>
  </View>
}
