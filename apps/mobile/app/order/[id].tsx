import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { formatCents, formatDate, statusLabel, processingLabel } from '@voxbazaar/shared'
import { api, fieldErrors } from '../../src/api'
import { useLoad } from '../../src/state'
import { Screen, Card, H1, H2, Muted, Field, Button, Alert, Photo, Badge, Loading, ErrorView, C, s } from '../../src/ui'

function Review({ vo, item, accessKey, onDone }: any) {
  const [rating, setRating] = useState(0), [body, setBody] = useState(''), [st, setSt] = useState<any>({})
  const submit = async () => { setSt({ busy: true }); try { await api.reviews.create({ vendorOrderId: vo.id, productId: item.productId, rating, body, key: accessKey }); onDone() } catch (error) { setSt({ error }) } }
  return <View style={{ gap: 8, padding: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: '#B9C6DA', borderRadius: 12 }}>
    <Text style={{ fontWeight: '700' }}>Review {item.title}</Text>
    <View style={s.row}>{[1, 2, 3, 4, 5].map((i) => <Pressable key={i} onPress={() => setRating(i)} accessibilityRole="radio" accessibilityLabel={`${i} stars`} accessibilityState={{ checked: rating === i }} hitSlop={8}><Text style={{ fontSize: 28, color: i <= rating ? C.star : '#D0D5DD' }}>★</Text></Pressable>)}</View>
    <Field label="Your review" multiline value={body} onChangeText={setBody} />
    {st.error && <Alert message={fieldErrors(st.error).rating || st.error.message} />}
    <Button small variant="outline" title="Post review" disabled={!rating} busy={st.busy} onPress={submit} />
  </View>
}

export default function OrderScreen() {
  const { id, key, placed } = useLocalSearchParams<{ id: string; key?: string; placed?: string }>()
  const res = useLoad(() => api.orders.get(id, key), [id, key])
  if (res.loading && !res.data) return <Screen><Loading /></Screen>
  if (res.error) return <Screen><ErrorView error={res.error} onRetry={res.reload} /></Screen>
  const o = res.data
  return <Screen>
    {placed === '1' && <Alert tone="success" message={`Thank you, your order is in. A confirmation was sent to ${o.email}.`} />}
    <H1>Order {o.id}</H1>
    <Muted>Placed {formatDate(o.createdAt)} · {o.vendorOrders.length} {o.vendorOrders.length === 1 ? 'maker' : 'makers'}</Muted>
    {o.payment?.status === 'requires_payment' && <Alert message="Waiting for payment confirmation." />}
    {o.vendorOrders.map((v: any) => <Card key={v.id}>
      <View style={[s.row, { justifyContent: 'space-between' }]}><H2>{v.shop.name}</H2><Badge label={statusLabel(v.status)} tone={['delivered', 'picked_up'].includes(v.status) ? 'success' : 'default'} /></View>
      {v.items.map((l: any) => <View key={l.productId + (l.variant || '')} style={{ gap: 8 }}>
        <View style={s.row}><Photo uri={l.image} style={{ width: 56, height: 56, borderRadius: 10 }} /><View style={{ flex: 1 }}><Text style={{ fontWeight: '700' }}>{l.title}</Text><Muted>{[l.variant, l.personalization && `“${l.personalization}”`, `Qty ${l.quantity}`].filter(Boolean).join(' · ')}</Muted></View><Text style={{ fontWeight: '700' }}>{formatCents(l.lineCents)}</Text></View>
        {['delivered', 'picked_up'].includes(v.status) && (v.reviewedProductIds?.includes(l.productId) ? <Muted>★ Thanks for your review.</Muted> : <Review vo={v} item={l} accessKey={key} onDone={res.reload} />)}
      </View>)}
      <Muted>{v.delivery === 'pickup' ? `Local pickup in ${v.shop.city}` : `Ships from ${v.shop.city}, ${v.shop.state} · ready in ${processingLabel(v.processingDays)}`}{v.tracking ? ` · ${v.carrier} ${v.tracking}` : ''}</Muted>
    </Card>)}
    <Card>
      <View style={[s.row, { justifyContent: 'space-between' }]}><Muted>Items</Muted><Text>{formatCents(o.itemsCents)}</Text></View>
      <View style={[s.row, { justifyContent: 'space-between' }]}><Muted>Shipping</Muted><Text>{formatCents(o.shippingCents)}</Text></View>
      <View style={[s.row, { justifyContent: 'space-between' }]}><Muted>Sales tax</Muted><Text>{formatCents(o.taxCents)}</Text></View>
      <View style={[s.row, { justifyContent: 'space-between' }]}><Text style={{ fontWeight: '800' }}>Total</Text><Text style={{ fontWeight: '800', fontSize: 18 }}>{formatCents(o.totalCents)}</Text></View>
    </Card>
  </Screen>
}
