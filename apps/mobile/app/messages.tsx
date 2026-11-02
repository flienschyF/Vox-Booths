import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { formatDate } from '@voxbazaar/shared'
import { api } from '../src/api'
import { useLoad, useSession } from '../src/state'
import { Screen, Card, Muted, Field, Button, Empty, Loading, ErrorView, C } from '../src/ui'

export default function Messages() {
  const { user } = useSession()
  const seller = user?.role === 'seller'
  const res = useLoad(() => api.messages.threads(), [user?.id])
  const [open, setOpen] = useState<string | null>(null), [reply, setReply] = useState(''), [busy, setBusy] = useState(false)
  if (!user) return <Screen><Muted>Sign in to see your messages.</Muted></Screen>
  if (res.loading) return <Screen><Loading /></Screen>
  if (res.error) return <Screen><ErrorView error={res.error} onRetry={res.reload} /></Screen>
  if (!res.data.length) return <Screen><Empty title="No messages yet" body={seller ? 'Questions from buyers appear here.' : 'Questions you send to makers appear here.'} /></Screen>
  const send = async (t: any) => { setBusy(true); try { const u = await api.messages.reply(t.id, reply); res.setData((l: any[]) => l.map((x) => (x.id === u.id ? u : x))); setReply('') } finally { setBusy(false) } }
  return <Screen>{res.data.map((t: any) => <Card key={t.id}>
    <Pressable onPress={() => setOpen(open === t.id ? null : t.id)} accessibilityRole="button" accessibilityState={{ expanded: open === t.id }}>
      <Text style={{ fontWeight: '800' }}>{seller ? t.buyerName : t.shopName}</Text>
      <Muted>{t.productTitle || 'General question'} · {formatDate(t.updatedAt)}{t.messages.at(-1).from === (seller ? 'buyer' : 'seller') ? ' · New reply' : ''}</Muted>
    </Pressable>
    {open === t.id && <View style={{ gap: 8 }}>
      {t.messages.map((m: any, i: number) => { const mine = m.from === (seller ? 'seller' : 'buyer'); return <View key={i} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '85%', backgroundColor: mine ? '#E8F0FF' : '#fff', borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 10 }}><Text>{m.body}</Text></View> })}
      <Field label="Reply" multiline value={reply} onChangeText={setReply} />
      <Button small title="Send" disabled={!reply.trim()} busy={busy} onPress={() => send(t)} />
    </View>}
  </Card>)}</Screen>
}
