import { useState } from 'react'
import { RefreshControl, ScrollView, Text, View } from 'react-native'
import * as WebBrowser from 'expo-web-browser'
import { can, formatCents, formatDate, statusLabel, STAFF_ROLE_LABEL } from '@voxbazaar/shared'
import { api, fieldErrors, WEB_URL } from '../../src/api'
import { useLoad, useSession } from '../../src/state'
import { Card, H1, Muted, Field, Button, Chip, Badge, Alert, Loading, ErrorView, Empty, C, s } from '../../src/ui'

function SellerReview({ shop, onDone }: any) {
  const [reason, setReason] = useState(''), [st, setSt] = useState<any>({})
  const act = async (status: string) => { setSt({ busy: status }); try { await api.admin.reviewSeller(shop.id, { status, reason }); onDone() } catch (error) { setSt({ error }) } }
  const v = shop.verificationDetail || {}
  return <Card>
    <Text style={{ fontWeight: '800', fontSize: 16 }}>{shop.name}</Text>
    <Muted>{shop.category} · {shop.city}, {shop.state} · {shop.owner?.email}</Muted>
    <Muted>Verification: {statusLabel(v.status || 'not_started')}{v.legalName ? ` · ${v.legalName}` : ''}{v.businessType ? ` · ${v.businessType}` : ''} · Payouts: {statusLabel(shop.payoutStatus)}</Muted>
    <Field label="Reason (required to reject)" value={reason} onChangeText={setReason} error={fieldErrors(st.error).reason} />
    {st.error && !fieldErrors(st.error).reason && <Alert message={st.error.message} />}
    <View style={s.row}><Button small title="Approve" busy={st.busy === 'approved'} onPress={() => act('approved')} /><Button small variant="outline" title="Reject" busy={st.busy === 'rejected'} onPress={() => act('rejected')} /></View>
  </Card>
}

export default function Admin() {
  const { user } = useSession()
  const [tab, setTab] = useState<'overview' | 'sellers' | 'reports' | 'orders'>('overview')
  const stats = useLoad(() => api.admin.stats(), [user?.id])
  const sellers = useLoad(() => (can(user, 'sellers:read') ? api.admin.sellers({ status: 'pending' }) : Promise.resolve([])), [user?.id])
  const reports = useLoad(() => (can(user, 'reports:manage') ? api.admin.reports() : Promise.resolve([])), [user?.id])
  const orders = useLoad(() => (can(user, 'orders:read') ? api.admin.orders() : Promise.resolve([])), [user?.id])
  if (user?.role !== 'admin') return <View style={{ padding: 16 }}><Empty title="Staff only" /></View>
  const tabs = [['overview', 'Overview', true], ['sellers', `Sellers (${sellers.data?.length ?? 0})`, can(user, 'sellers:read')], ['reports', 'Reports', can(user, 'reports:manage')], ['orders', 'Orders', can(user, 'orders:read')]] as const
  const reload = () => { stats.reload(); sellers.reload(); reports.reload(); orders.reload() }
  return <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={stats.loading} onRefresh={reload} />}>
    <Muted>{STAFF_ROLE_LABEL[user.staffRole as 'support']} · {user.email}</Muted>
    <View style={[s.row, { flexWrap: 'wrap' }]}>{tabs.filter((t) => t[2]).map(([k, l]) => <Chip key={k} label={l} selected={tab === k} onPress={() => setTab(k as any)} />)}</View>
    {tab === 'overview' && (stats.loading ? <Loading /> : stats.error ? <ErrorView error={stats.error} onRetry={stats.reload} /> : <>
      <H1>Marketplace</H1>
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        {[['GMV', formatCents(stats.data.gmvCents)], ['Platform fees', formatCents(stats.data.feesCents)], ['Active sellers', stats.data.sellers], ['Awaiting review', stats.data.pendingSellers], ['Live listings', stats.data.products], ['Open reports', stats.data.openReports]].map(([l, v]) =>
          <Card key={l as string} style={{ flexBasis: '47%', flexGrow: 1 }}><Muted>{l}</Muted><Text style={{ fontSize: 22, fontWeight: '800' }}>{v}</Text></Card>)}
      </View>
      <Button variant="outline" title="Full Marketplace Admin on web" onPress={() => WebBrowser.openBrowserAsync(WEB_URL + '/admin')} />
    </>)}
    {tab === 'sellers' && (sellers.loading ? <Loading /> : sellers.data.length ? sellers.data.map((sh: any) => (can(user, 'sellers:review') ? <SellerReview key={sh.id} shop={sh} onDone={reload} /> : <Card key={sh.id}><Text style={{ fontWeight: '700' }}>{sh.name}</Text><Muted>{sh.city}, {sh.state}</Muted></Card>))
      : <Empty title="No applications waiting" />)}
    {tab === 'reports' && (reports.loading ? <Loading /> : reports.data.filter((r: any) => r.status === 'open').length ? reports.data.filter((r: any) => r.status === 'open').map((r: any) => <Card key={r.id}>
      <Badge label={r.targetType.toUpperCase()} /><Text style={{ fontWeight: '700' }}>{r.target}</Text><Muted>{r.reason}{r.details ? ` · ${r.details}` : ''} · {formatDate(r.at)}</Muted>
      <View style={s.row}><Button small title="Resolved" onPress={async () => { await api.admin.resolveReport(r.id, 'resolved'); reports.reload() }} /><Button small variant="outline" title="Dismiss" onPress={async () => { await api.admin.resolveReport(r.id, 'dismissed'); reports.reload() }} /></View>
      <Muted>To remove a listing or suspend a shop, use Listings or Sellers on web.</Muted>
    </Card>) : <Empty title="No open reports" />)}
    {tab === 'orders' && (orders.loading ? <Loading /> : orders.data.length ? orders.data.slice(0, 50).map((o: any) => <Card key={o.id}>
      <View style={[s.row, { justifyContent: 'space-between' }]}><Text style={{ fontWeight: '800' }}>{o.id}</Text><Text style={{ fontWeight: '800' }}>{formatCents(o.totalCents)}</Text></View>
      <Muted>{formatDate(o.createdAt)} · {o.email}</Muted>
      {o.vendorOrders.map((v: any) => <Muted key={v.id}>{v.shop.name}: {statusLabel(v.status)}</Muted>)}
    </Card>) : <Empty title="No orders yet" />)}
    {tab === 'orders' && <Muted>Refunds are issued from Orders & refunds on web.</Muted>}
  </ScrollView>
}
