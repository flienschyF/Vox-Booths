import { useEffect, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { api } from '../../src/api'
import { useLoad } from '../../src/state'
import { Grid } from '../../src/ProductTile'
import { Screen, Field, Chip, Muted, Loading, ErrorView, Empty } from '../../src/ui'

const TAGS = [['personalized', 'Personalized'], ['free-shipping', 'Free shipping'], ['pickup', 'Local pickup'], ['on-sale', 'On sale'], ['made-to-order', 'Made to order']]

export default function Browse() {
  const params = useLocalSearchParams<{ q?: string; category?: string }>()
  const [q, setQ] = useState(params.q || ''), [submitted, setSubmitted] = useState(params.q || '')
  const [category, setCategory] = useState(params.category || ''), [tag, setTag] = useState('')
  const [sort, setSort] = useState('newest')
  useEffect(() => { if (params.q !== undefined) { setQ(params.q); setSubmitted(params.q) } if (params.category !== undefined) setCategory(params.category) }, [params.q, params.category])
  const cats = useLoad(() => api.catalog.categories(), [])
  const res = useLoad(() => api.catalog.products({ q: submitted, category, tags: tag, sort, limit: 40 }), [submitted, category, tag, sort])
  return <Screen>
    <Field label="Search" value={q} onChangeText={setQ} placeholder="Search handmade products and makers" returnKeyType="search" onSubmitEditing={() => setSubmitted(q.trim())} />
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      <Chip label="All" selected={!category} onPress={() => setCategory('')} />
      {(cats.data || []).map((c: any) => <Chip key={c.slug} label={c.name} selected={category === c.slug} onPress={() => setCategory(c.slug)} />)}
    </ScrollView>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {TAGS.map(([k, l]) => <Chip key={k} label={l} selected={tag === k} onPress={() => setTag(tag === k ? '' : k)} />)}
      {[['newest', 'Newest'], ['rating', 'Top rated'], ['price-asc', 'Price ↑'], ['price-desc', 'Price ↓']].map(([k, l]) => <Chip key={k} label={l} selected={sort === k} onPress={() => setSort(k)} />)}
    </ScrollView>
    {res.loading ? <Loading /> : res.error ? <ErrorView error={res.error} onRetry={res.reload} />
      : res.data.items.length ? <View style={{ gap: 10 }}><Muted>{res.data.total} results</Muted><Grid items={res.data.items} /></View>
      : <Empty title="No matches" body="Try another search or remove a filter." />}
  </Screen>
}
