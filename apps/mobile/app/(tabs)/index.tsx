import { useState } from 'react'
import { Pressable, ScrollView, Text, View } from 'react-native'
import { router } from 'expo-router'
import { api } from '../../src/api'
import { useLoad } from '../../src/state'
import { Grid } from '../../src/ProductTile'
import { Screen, H1, H2, Eyebrow, Muted, Field, Button, Card, Photo, Loading, ErrorView, Verified, Stars, C } from '../../src/ui'

export default function Home() {
  const [q, setQ] = useState('')
  const home = useLoad(() => api.catalog.home(), [])
  const cats = useLoad(() => api.catalog.categories(), [])
  const fresh = useLoad(() => api.catalog.products({ sort: 'newest', limit: 6 }), [])
  const banner = home.data?.banner
  const products = home.data?.featuredProducts?.length ? home.data.featuredProducts : fresh.data?.items || []
  return <Screen>
    {banner?.enabled && banner.title ? <Pressable onPress={() => banner.linkUrl && router.push(banner.linkUrl.startsWith('/products') ? '/browse' : '/')} style={{ backgroundColor: '#123E8C', borderRadius: 12, padding: 12 }}>
      <Text style={{ color: '#fff', fontWeight: '700' }}>{banner.title}</Text>{banner.body ? <Text style={{ color: '#DCE6FB', fontSize: 12 }}>{banner.body}</Text> : null}
    </Pressable> : null}
    <Eyebrow>Independent makers across the U.S.</Eyebrow>
    <H1>Discover something <Text style={{ color: C.blue }}>made different.</Text></H1>
    <Muted>Shop handmade goods from independent makers and small businesses.</Muted>
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
      <View style={{ flex: 1 }}><Field label="Search" value={q} onChangeText={setQ} placeholder="Mugs, jewelry, makers…" returnKeyType="search" onSubmitEditing={() => router.push({ pathname: '/browse', params: { q } })} /></View>
      <Button title="Go" onPress={() => router.push({ pathname: '/browse', params: { q } })} />
    </View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
      {(cats.data || []).map((c: any) => <Pressable key={c.slug} onPress={() => router.push({ pathname: '/browse', params: { category: c.slug } })} style={{ width: 130 }}>
        <Photo uri={c.image} style={{ width: 130, height: 90, borderRadius: 12 }} /><Text style={{ fontWeight: '700', fontSize: 13, marginTop: 6 }}>{c.name}</Text><Muted>{c.productCount} items</Muted>
      </Pressable>)}
    </ScrollView>
    <H2>{home.data?.featuredProducts?.length ? 'Featured finds' : 'New arrivals'}</H2>
    {fresh.loading && home.loading ? <Loading /> : fresh.error ? <ErrorView error={fresh.error} onRetry={fresh.reload} /> : <Grid items={products} />}
    <H2>Meet the Makers</H2>
    {(home.data?.featuredShops || []).slice(0, 4).map((s: any) => <Pressable key={s.id} onPress={() => router.push(`/shop/${s.slug}`)}>
      <Card style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <Photo uri={s.logo} style={{ width: 56, height: 56, borderRadius: 28 }} />
        <View style={{ flex: 1, gap: 3 }}><Text style={{ fontWeight: '700', fontSize: 15 }}>{s.name}</Text><Muted>{s.city}, {s.state}{s.founding ? ' · Founding Maker' : ''}</Muted>{s.verified && <Verified />}{s.ratingCount > 0 && <Stars value={s.ratingAvg} count={s.ratingCount} />}</View>
      </Card>
    </Pressable>)}
    <Card style={{ backgroundColor: C.tint, borderColor: '#CDDCFB' }}>
      <H2>Have something special to sell?</H2>
      <Muted>Open your own branded booth. Founding Makers get free setup and six months of Growth features.</Muted>
      <Button title="Open Your Shop" variant="outline" onPress={() => router.push('/account?sell=1')} />
    </Card>
  </Screen>
}
