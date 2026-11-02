import { Text, View } from 'react-native'
import { Stack, useLocalSearchParams } from 'expo-router'
import { formatCents, processingLabel } from '@voxbazaar/shared'
import { api } from '../../src/api'
import { useLoad } from '../../src/state'
import { Grid } from '../../src/ProductTile'
import { Screen, Card, H1, H2, Muted, Photo, Stars, Verified, Loading, ErrorView, C } from '../../src/ui'

export default function ShopScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>()
  const res = useLoad(() => api.catalog.shop(slug), [slug])
  if (res.loading) return <Screen><Loading /></Screen>
  if (res.error) return <Screen><ErrorView error={res.error} onRetry={res.reload} /></Screen>
  const { shop, products, reviews } = res.data
  const sh = shop.shipping
  return <Screen padded={false}>
    <Stack.Screen options={{ title: shop.name }} />
    <Photo uri={shop.cover} style={{ width: '100%', height: 160 }} />
    <View style={{ padding: 16, gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <Photo uri={shop.logo} style={{ width: 64, height: 64, borderRadius: 16, borderWidth: 3, borderColor: '#fff', marginTop: -40 }} />
        <Text style={{ color: shop.brandColor || C.blue, fontWeight: '800', fontSize: 11, letterSpacing: 1 }}>{shop.founding ? 'FOUNDING MAKER' : 'INDEPENDENT MAKER'}</Text>
      </View>
      <H1>{shop.name}</H1>
      {!!shop.tagline && <Muted>{shop.tagline}</Muted>}
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>{shop.verified && <Verified />}{shop.ratingCount > 0 && <Stars value={shop.ratingAvg} count={shop.ratingCount} />}<Muted>{shop.city}, {shop.stateName}</Muted></View>
      <Card>
        <Text style={{ fontWeight: '700' }}>About the maker</Text><Muted>{shop.story}</Muted>
        <Muted>Ready to ship in {processingLabel(sh.processingDays)} · {sh.flatRateCents === 0 ? 'Free shipping' : `${formatCents(sh.flatRateCents)} shipping${sh.freeOverCents != null ? `, free over ${formatCents(sh.freeOverCents)}` : ''}`}{sh.pickup ? ` · Pickup in ${shop.city}` : ''}</Muted>
        <Muted>Returns: {shop.policies?.returns}</Muted>
      </Card>
      <H2>Shop {shop.name} ({products.length})</H2>
      <Grid items={products} />
      <H2>Reviews</H2>
      {reviews.length ? reviews.map((r: any) => <Card key={r.id}><Stars value={r.rating} /><Text style={{ fontWeight: '700' }}>{r.authorName} · {r.productTitle}</Text>{!!r.body && <Muted>{r.body}</Muted>}</Card>) : <Muted>{shop.name} is new on VoxBazaar.</Muted>}
    </View>
  </Screen>
}
