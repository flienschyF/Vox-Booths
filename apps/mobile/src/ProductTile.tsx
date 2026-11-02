import { Pressable, Text, View, useWindowDimensions } from 'react-native'
import { router } from 'expo-router'
import { Photo, Price, Stars, C } from './ui'

export function ProductTile({ p }: { p: any }) {
  const { width } = useWindowDimensions()
  const w = (Math.min(width, 700) - 16 * 2 - 12) / 2
  return <Pressable onPress={() => router.push(`/product/${p.slug}`)} accessibilityRole="link" accessibilityLabel={`${p.title}, ${p.shop?.name}`}
    style={{ width: w, backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: C.line, overflow: 'hidden' }}>
    <Photo uri={p.images?.[0]} style={{ width: '100%', aspectRatio: 1 }} />
    <View style={{ padding: 10, gap: 4 }}>
      <Text numberOfLines={1} style={{ fontSize: 11, color: C.muted }}>{p.shop?.name} · {p.shop?.state}</Text>
      <Text numberOfLines={2} style={{ fontSize: 14, fontWeight: '600', color: C.text, minHeight: 36 }}>{p.title}</Text>
      <Price cents={p.fromPriceCents ?? p.priceCents} was={p.hasPriceRange ? null : p.salePriceCents != null ? p.priceCents : null} from={p.hasPriceRange} />
      {p.ratingCount > 0 && <Stars value={p.ratingAvg} count={p.ratingCount} />}
      {p.freeShipping && <Text style={{ fontSize: 11, color: '#3A6B3F', fontWeight: '700' }}>Free shipping</Text>}
    </View>
  </Pressable>
}

export const Grid = ({ items }: { items: any[] }) =>
  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>{items.map((p) => <ProductTile key={p.id} p={p} />)}</View>
