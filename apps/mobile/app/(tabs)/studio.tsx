import { useState } from 'react'
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native'
import { router, useFocusEffect } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { useCallback } from 'react'
import { formatCents, formatDate, statusLabel, VENDOR_ORDER_FLOW } from '@voxbazaar/shared'
import { api, fieldErrors, WEB_URL } from '../../src/api'
import { useLoad, useSession } from '../../src/state'
import { Screen, Card, H1, H2, Muted, Field, Button, Chip, Badge, Alert, Photo, Loading, ErrorView, Empty, C, s } from '../../src/ui'

const ACTIONS: Record<string, string> = { shipped: 'Mark shipped', delivered: 'Mark delivered', ready_for_pickup: 'Ready for pickup', picked_up: 'Picked up', cancelled: 'Cancel' }

function OrderCard({ o, onChange }: any) {
  const [carrier, setCarrier] = useState(o.carrier || 'USPS'), [tracking, setTracking] = useState(o.tracking || ''), [st, setSt] = useState<any>({})
  const act = async (status: string) => { setSt({ busy: status }); try { onChange(await api.seller.updateOrder(o.id, { status, carrier, tracking })); setSt({}) } catch (error) { setSt({ error }) } }
  return <Card>
    <View style={[s.row, { justifyContent: 'space-between' }]}><Text style={{ fontWeight: '800' }}>{o.id}</Text><Badge label={statusLabel(o.status)} /></View>
    <Muted>{formatDate(o.createdAt)} · {o.delivery === 'pickup' ? `Pickup · ${o.buyer.name}` : `Ship to ${o.shipTo?.name}, ${o.shipTo?.city}, ${o.shipTo?.state}`}</Muted>
    {o.items.map((l: any) => <Text key={l.productId + (l.variant || '')}>{l.title}{l.variant ? ` (${l.variant})` : ''} × {l.quantity}{l.personalization ? `\nPersonalization: “${l.personalization}”` : ''}</Text>)}
    <Muted>You earn {formatCents(o.payoutCents)} (fee {formatCents(o.platformFeeCents)})</Muted>
    {o.delivery === 'ship' && o.status === 'awaiting_shipment' && <>
      <View style={[s.row, { flexWrap: 'wrap' }]}>{['USPS', 'UPS', 'FedEx'].map((c) => <Chip key={c} label={c} selected={carrier === c} onPress={() => setCarrier(c)} />)}</View>
      <Field label="Tracking number" value={tracking} onChangeText={setTracking} autoCapitalize="characters" error={fieldErrors(st.error).tracking} />
    </>}
    {st.error && !fieldErrors(st.error).tracking && <Alert message={st.error.message} />}
    <View style={[s.row, { flexWrap: 'wrap' }]}>{(VENDOR_ORDER_FLOW[o.status] || []).map((next) => <Button key={next} small variant={next === 'cancelled' ? 'outline' : 'primary'} title={ACTIONS[next] || next} busy={st.busy === next} onPress={() => act(next)} />)}</View>
  </Card>
}

export default function Studio() {
  const { user } = useSession()
  const [tab, setTab] = useState<'overview' | 'orders' | 'products'>('overview')
  const dash = useLoad(() => api.seller.dashboard(), [user?.id])
  const orders = useLoad(() => api.seller.orders(), [user?.id])
  const products = useLoad(() => api.seller.products(), [user?.id])
  useFocusEffect(useCallback(() => { products.reload() }, [])) // refresh after editing a product
  if (user?.role !== 'seller') return <Screen><Empty title="For sellers" body="Open your shop from the Account tab." /></Screen>
  const refreshing = dash.loading || orders.loading
  const reload = () => { dash.reload(); orders.reload(); products.reload() }
  return <View style={{ flex: 1, backgroundColor: C.bg }}>
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}>
      <View style={[s.row, { flexWrap: 'wrap' }]}>{(['overview', 'orders', 'products'] as const).map((t) => <Chip key={t} label={t[0].toUpperCase() + t.slice(1)} selected={tab === t} onPress={() => setTab(t)} />)}</View>
      {tab === 'overview' && (dash.loading ? <Loading /> : dash.error ? <ErrorView error={dash.error} onRetry={dash.reload} /> : <>
        <H1>{dash.data.shop.name}</H1>
        {dash.data.shop.status !== 'approved' && <Alert message={dash.data.shop.status === 'pending' ? 'Your shop is under review. Set everything up now.' : `Your shop is ${dash.data.shop.status}. ${dash.data.shop.statusReason}`} />}
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          {[['Sales', formatCents(dash.data.stats.salesCents)], ['You earn', formatCents(dash.data.stats.payoutCents)], ['Open orders', dash.data.stats.openOrders], ['Products', `${dash.data.stats.published}/${dash.data.stats.products}`]].map(([l, v]) =>
            <Card key={l as string} style={{ flexBasis: '47%', flexGrow: 1 }}><Muted>{l}</Muted><Text style={{ fontSize: 22, fontWeight: '800' }}>{v}</Text></Card>)}
        </View>
        {dash.data.unreadThreads > 0 && <Button variant="outline" title={`${dash.data.unreadThreads} buyer message(s) waiting`} onPress={() => router.push('/messages')} />}
        {dash.data.lowStock.map((p: any) => <Alert key={p.title} message={`${p.title}: ${p.stock === 0 ? 'sold out' : `only ${p.stock} left`}`} />)}
        <Card>
          <Text style={{ fontWeight: '700' }}>Booth, shipping, payouts and verification</Text>
          <Muted>These settings are easier on a larger screen.</Muted>
          <Button variant="outline" title="Open My Shop Dashboard on web" onPress={() => WebBrowser.openBrowserAsync(WEB_URL + '/studio')} />
        </Card>
      </>)}
      {tab === 'orders' && (orders.loading ? <Loading /> : orders.error ? <ErrorView error={orders.error} onRetry={orders.reload} /> : orders.data.length
        ? orders.data.map((o: any) => <OrderCard key={o.id} o={o} onChange={(u: any) => { orders.setData((l: any[]) => l.map((x) => (x.id === u.id ? { ...x, ...u } : x))); dash.reload() }} />)
        : <Empty title="No orders yet" body="Share your booth link to get your first sale." />)}
      {tab === 'products' && <>
        <Button title="+ Add product" onPress={() => router.push('/studio/product')} />
        {products.loading ? <Loading /> : (products.data || []).map((p: any) => <Pressable key={p.id} onPress={() => router.push({ pathname: '/studio/product', params: { id: p.id } })}>
          <Card style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Photo uri={p.images[0]} style={{ width: 56, height: 56, borderRadius: 10 }} />
            <View style={{ flex: 1 }}><Text style={{ fontWeight: '700' }}>{p.title}</Text><Muted>{formatCents(p.salePriceCents ?? p.priceCents)} · {p.stock == null ? (p.variants?.options?.some((o: any) => o.stock != null) ? 'Stock per option' : 'Made to order') : `${p.stock} in stock`}</Muted></View>
            <Badge label={statusLabel(p.status)} tone={p.status === 'published' ? 'success' : 'default'} />
          </Card>
        </Pressable>)}
      </>}
    </ScrollView>
  </View>
}
