import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { formatCents, formatDate, statusLabel, STAFF_ROLE_LABEL, US_STATES } from '@voxbazaar/shared'
import { api, fieldErrors, WEB_URL, request, saveSession } from '../../src/api'
import { useSession, useLoad } from '../../src/state'
import { Screen, Card, H1, H2, Muted, Field, Button, Chip, Alert, Loading, Empty, Badge, s } from '../../src/ui'

function AuthForms() {
  const { login, register } = useSession()
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [f, setF] = useState({ fullName: '', email: '', password: '' })
  const [error, setError] = useState<any>(null), [busy, setBusy] = useState(false)
  const errs = fieldErrors(error)
  const submit = async () => {
    setBusy(true); setError(null)
    try { mode === 'login' ? await login(f.email, f.password) : await register(f) } catch (e) { setError(e) } finally { setBusy(false) }
  }
  return <Screen>
    <H1>{mode === 'login' ? 'Welcome back' : 'Create your account'}</H1>
    <Muted>Track orders, message makers and manage your shop.</Muted>
    {error && !Object.keys(errs).length && <Alert message={error.message} />}
    {mode === 'register' && <Field label="Full name" value={f.fullName} onChangeText={(v) => setF({ ...f, fullName: v })} autoComplete="name" error={errs.fullName} />}
    <Field label="Email" value={f.email} onChangeText={(v) => setF({ ...f, email: v })} autoCapitalize="none" keyboardType="email-address" autoComplete="email" error={errs.email} />
    <Field label="Password" value={f.password} onChangeText={(v) => setF({ ...f, password: v })} secureTextEntry autoComplete={mode === 'login' ? 'password' : 'new-password'} error={errs.password} />
    <Button title={mode === 'login' ? 'Sign in' : 'Create account'} onPress={submit} busy={busy} />
    <Button variant="ghost" title={mode === 'login' ? 'New to VoxBazaar? Create an account' : 'Already have an account? Sign in'} onPress={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(null) }} />
    {mode === 'login' && <Button variant="ghost" title="Forgot password?" onPress={() => WebBrowser.openBrowserAsync(WEB_URL + '/forgot-password')} />}
  </Screen>
}

function OpenShop({ onDone }: { onDone: () => void }) {
  const { setUser } = useSession()
  const [f, setF] = useState({ shopName: '', category: 'Home & living', city: '', state: 'VA' })
  const [agree, setAgree] = useState(false), [error, setError] = useState<any>(null), [busy, setBusy] = useState(false)
  const errs = fieldErrors(error)
  const submit = async () => {
    if (!agree) return setError({ message: 'Please accept the Seller Policy.' })
    setBusy(true); setError(null)
    try { const d = await request('POST', '/api/seller/applications', { body: { ...f, client: 'mobile' } }); await saveSession(d); setUser(d.user); onDone() } catch (e) { setError(e) } finally { setBusy(false) }
  }
  return <Card>
    <H2>Open Your Shop</H2>
    <Muted>US-based makers only at launch. Your home address is never shown; buyers see your city and state.</Muted>
    {error && !Object.keys(errs).length && <Alert message={error.message} />}
    <Field label="Shop name" value={f.shopName} onChangeText={(v) => setF({ ...f, shopName: v })} error={errs.shopName} />
    <Field label="What do you make?" value={f.category} onChangeText={(v) => setF({ ...f, category: v })} error={errs.category} />
    <Field label="City" value={f.city} onChangeText={(v) => setF({ ...f, city: v })} error={errs.city} />
    <Field label="State (2 letters)" value={f.state} autoCapitalize="characters" maxLength={2} onChangeText={(v) => setF({ ...f, state: v.toUpperCase() })} error={errs.state || (f.state.length === 2 && !US_STATES[f.state] ? 'Use a US state code' : undefined)} />
    <Pressable onPress={() => setAgree(!agree)} style={s.row} accessibilityRole="checkbox" accessibilityState={{ checked: agree }}><Text style={{ fontSize: 18 }}>{agree ? '☑' : '☐'}</Text><Muted>I agree to the Seller Policy and Prohibited Items Policy.</Muted></Pressable>
    <Button title="Open Your Shop" onPress={submit} busy={busy} />
  </Card>
}

export default function Account() {
  const { user, ready, logout } = useSession()
  const params = useLocalSearchParams<{ sell?: string }>()
  const [showSell, setShowSell] = useState(params.sell === '1')
  const orders = useLoad(() => (user ? api.orders.list() : Promise.resolve([])), [user?.id])
  if (!ready) return <Screen><Loading /></Screen>
  if (!user) return <AuthForms />
  return <Screen>
    <H1>Hi, {user.fullName.split(' ')[0]}</H1>
    <View style={[s.row, { flexWrap: 'wrap' }]}>
      <Badge label={user.role === 'admin' ? STAFF_ROLE_LABEL[user.staffRole as 'support'] || 'Staff' : user.role === 'seller' ? 'Seller' : 'Buyer'} />
      <Muted>{user.email}</Muted>
    </View>
    <View style={[s.row, { flexWrap: 'wrap' }]}>
      <Chip label="Messages" onPress={() => router.push('/messages')} />
      <Chip label="Help & policies" onPress={() => WebBrowser.openBrowserAsync(WEB_URL + '/help/buyer-promise')} />
      {user.role === 'seller' && <Chip label="Full dashboard on web" onPress={() => WebBrowser.openBrowserAsync(WEB_URL + '/studio')} />}
      {user.role === 'admin' && <Chip label="Full admin on web" onPress={() => WebBrowser.openBrowserAsync(WEB_URL + '/admin')} />}
    </View>
    {user.role === 'buyer' && (showSell ? <OpenShop onDone={() => { router.replace('/studio') }} /> : <Button variant="outline" title="Open Your Shop" onPress={() => setShowSell(true)} />)}
    <H2>Your orders</H2>
    {orders.loading ? <Loading /> : (orders.data || []).length ? (orders.data as any[]).map((o) => <Pressable key={o.id} onPress={() => router.push(`/order/${o.id}`)}>
      <Card><View style={[s.row, { justifyContent: 'space-between' }]}><Text style={{ fontWeight: '800' }}>{o.id}</Text><Text style={{ fontWeight: '800' }}>{formatCents(o.totalCents)}</Text></View>
        <Muted>{formatDate(o.createdAt)} · {o.vendorOrders.map((v: any) => `${v.shop.name}: ${statusLabel(v.status)}`).join(' · ')}</Muted></Card>
    </Pressable>) : <Empty title="No orders yet" body="Your orders appear here." />}
    <Button variant="outline" title="Sign out" onPress={logout} />
  </Screen>
}
