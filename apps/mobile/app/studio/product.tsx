import { useEffect, useState } from 'react'
import { Pressable, ScrollView, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import * as ImagePicker from 'expo-image-picker'
import { centsToDollars, dollarsToCents } from '@voxbazaar/shared'
import { api, fieldErrors } from '../../src/api'
import { useLoad } from '../../src/state'
import { Screen, Card, H2, Muted, Field, Button, Chip, Alert, Photo, Loading, s } from '../../src/ui'

/** Quick product editor for phones: photos from camera/gallery, price, stock, status. Variations and personalization are kept as-is (edit them on web). */
export default function ProductEditor() {
  const { id } = useLocalSearchParams<{ id?: string }>()
  const cats = useLoad(() => api.catalog.categories(), [])
  const existing = useLoad(() => (id ? api.seller.product(id) : Promise.resolve(null)), [id])
  const [f, setF] = useState<any>({ title: '', category: '', description: '', price: '', salePrice: '', stock: '1', madeToOrder: false, images: [] as string[], status: 'published' })
  const [st, setSt] = useState<any>({})
  useEffect(() => {
    const p = existing.data
    if (p) setF({ ...p, price: centsToDollars(p.priceCents), salePrice: p.salePriceCents != null ? centsToDollars(p.salePriceCents) : '', stock: p.stock == null ? '' : String(p.stock), madeToOrder: p.stock == null && !p.variants?.options?.some((o: any) => o.stock != null) })
  }, [existing.data])
  const set = (k: string) => (v: any) => setF((x: any) => ({ ...x, [k]: v }))
  const errs = fieldErrors(st.error)
  const perOption = !!f.variants?.options?.some((o: any) => o.stock != null)

  const pick = async (camera: boolean) => {
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (!perm.granted) return setSt({ error: { message: 'Permission is needed to add photos.' } })
    const r = camera ? await ImagePicker.launchCameraAsync({ quality: 0.8, allowsEditing: true, aspect: [1, 1] }) : await ImagePicker.launchImageLibraryAsync({ quality: 0.8, mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1] })
    if (r.canceled) return
    setSt({ uploading: true })
    try { const a = r.assets[0]; const { url } = await api.media.upload(a.uri, a.mimeType || 'image/jpeg'); setF((x: any) => ({ ...x, images: [...x.images, url].slice(0, 8) })); setSt({}) } catch (error) { setSt({ error }) }
  }
  const save = async () => {
    setSt({ busy: true })
    try {
      await api.seller.saveProduct({ ...(existing.data || {}), id: id || undefined, title: f.title, category: f.category, description: f.description, priceCents: dollarsToCents(f.price || '0'),
        salePriceCents: f.salePrice === '' ? null : dollarsToCents(f.salePrice), madeToOrder: f.madeToOrder, vintage: !!existing.data?.tags?.includes('vintage'), stock: f.madeToOrder || perOption ? null : Number.parseInt(f.stock, 10), images: f.images, status: f.status })
      router.back()
    } catch (error) { setSt({ error }) }
  }
  if (id && existing.loading) return <Screen><Loading /></Screen>
  return <Screen>
    {st.error && <Alert message={Object.keys(errs).length ? 'Please check the highlighted fields.' : st.error.message} />}
    <Card>
      <H2>Photos</H2>
      <ScrollView horizontal contentContainerStyle={{ gap: 8 }}>{f.images.map((u: string, i: number) => <Pressable key={u + i} onLongPress={() => set('images')(f.images.filter((_: any, j: number) => j !== i))} accessibilityHint="Long press to remove"><Photo uri={u} style={{ width: 84, height: 84, borderRadius: 10 }} /></Pressable>)}</ScrollView>
      {!!errs.images && <Text style={{ color: '#B42318' }}>{errs.images}</Text>}
      <View style={s.row}><Button small variant="outline" title="Take photo" busy={st.uploading} onPress={() => pick(true)} /><Button small variant="outline" title="From gallery" busy={st.uploading} onPress={() => pick(false)} /></View>
      <Muted>First photo is the main image. Long-press a photo to remove it.</Muted>
    </Card>
    <Card>
      <Field label="Title" value={f.title} onChangeText={set('title')} maxLength={140} error={errs.title} />
      <Text style={{ fontWeight: '700' }}>Category</Text>
      <View style={[s.row, { flexWrap: 'wrap' }]}>{(cats.data || []).map((c: any) => <Chip key={c.slug} label={c.name} selected={f.category === c.slug} onPress={() => set('category')(c.slug)} />)}</View>
      {!!errs.category && <Text style={{ color: '#B42318' }}>{errs.category}</Text>}
      <Field label="Description" multiline value={f.description} onChangeText={set('description')} />
    </Card>
    <Card>
      <View style={s.row}><View style={{ flex: 1 }}><Field label="Price (USD)" keyboardType="decimal-pad" value={f.price} onChangeText={set('price')} error={errs.priceCents} /></View>
        <View style={{ flex: 1 }}><Field label="Sale price" keyboardType="decimal-pad" value={f.salePrice} onChangeText={set('salePrice')} error={errs.salePriceCents} /></View></View>
      {perOption ? <Muted>Stock is tracked per option ({f.variants.options.map((o: any) => `${o.label}: ${o.stock ?? '–'}`).join(', ')}). Edit options on web.</Muted> : <>
        <View style={[s.row, { flexWrap: 'wrap' }]}><Chip label="In stock" selected={!f.madeToOrder} onPress={() => set('madeToOrder')(false)} /><Chip label="Made to order" selected={f.madeToOrder} onPress={() => set('madeToOrder')(true)} /></View>
        {!f.madeToOrder && <Field label="Quantity in stock" keyboardType="number-pad" value={f.stock} onChangeText={set('stock')} error={errs.stock} />}
      </>}
      <View style={[s.row, { flexWrap: 'wrap' }]}><Chip label="Published" selected={f.status === 'published'} onPress={() => set('status')('published')} /><Chip label="Draft" selected={f.status === 'draft'} onPress={() => set('status')('draft')} /></View>
    </Card>
    <Button title={id ? 'Save changes' : 'Add product'} onPress={save} busy={st.busy} />
  </Screen>
}
