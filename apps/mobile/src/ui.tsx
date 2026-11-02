import { ActivityIndicator, Image, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native'
import { useState, type ReactNode } from 'react'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { formatCents } from '@voxbazaar/shared'

export const C = { bg: '#F4F4F4', surface: '#FFFFFF', text: '#142033', muted: '#4E5F78', blue: '#1B63E0', blueDark: '#1552BC', line: '#E3E8EF', danger: '#B42318', success: '#05603A', successBg: '#ECFDF3', star: '#B7791F', tint: '#EAF0FF' }
export const serif = Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia' })

export function Screen({ children, scroll = true, padded = true, style }: { children: ReactNode; scroll?: boolean; padded?: boolean; style?: ViewStyle }) {
  const content = <View style={[padded && { padding: 16, gap: 14 }, style]}>{children}</View>
  return <View style={{ flex: 1, backgroundColor: C.bg }}>{scroll ? <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 40 }}>{content}</ScrollView> : content}</View>
}
export const H1 = ({ children }: { children: ReactNode }) => <Text style={s.h1}>{children}</Text>
export const H2 = ({ children }: { children: ReactNode }) => <Text style={s.h2}>{children}</Text>
export const Eyebrow = ({ children }: { children: ReactNode }) => <Text style={s.eyebrow}>{children}</Text>
export const Muted = ({ children, style }: { children: ReactNode; style?: any }) => <Text style={[s.muted, style]}>{children}</Text>
export const Card = ({ children, style }: { children: ReactNode; style?: ViewStyle }) => <View style={[s.card, style]}>{children}</View>

export function Button({ title, onPress, variant = 'primary', disabled, busy, small }: { title: string; onPress?: () => void; variant?: 'primary' | 'outline' | 'danger' | 'ghost'; disabled?: boolean; busy?: boolean; small?: boolean }) {
  const st = variant === 'primary' ? s.btnPrimary : variant === 'danger' ? s.btnDanger : variant === 'ghost' ? s.btnGhost : s.btnOutline
  const tc = variant === 'primary' || variant === 'danger' ? '#fff' : variant === 'ghost' ? C.blue : C.text
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: disabled || busy }} onPress={onPress} disabled={disabled || busy}
    style={({ pressed }) => [s.btn, small && s.btnSmall, st, (disabled || busy) && { opacity: 0.5 }, pressed && { opacity: 0.85 }]}>
    {busy ? <ActivityIndicator color={tc} /> : <Text style={[s.btnText, { color: tc }, small && { fontSize: 13 }]}>{title}</Text>}
  </Pressable>
}

export function Field({ label, error, ...props }: TextInputProps & { label: string; error?: string }) {
  return <View style={{ gap: 6 }}>
    <Text style={s.label}>{label}</Text>
    <TextInput placeholderTextColor="#8A97A8" {...props} style={[s.input, props.multiline && { minHeight: 90, textAlignVertical: 'top' }, !!error && { borderColor: C.danger }, props.style]} accessibilityLabel={label} />
    {!!error && <Text style={s.error}>{error}</Text>}
  </View>
}

export function Chip({ label, selected, onPress, disabled }: { label: string; selected?: boolean; onPress?: () => void; disabled?: boolean }) {
  return <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ selected, disabled }} style={[s.chip, selected && s.chipOn, disabled && { opacity: 0.45 }]}>
    <Text style={[s.chipText, selected && { color: '#114BAB' }]}>{label}</Text>
  </Pressable>
}

export function Photo({ uri, style }: { uri?: string; style?: any }) {
  const [failed, setFailed] = useState(false)
  return uri && !failed ? <Image source={{ uri }} style={[{ backgroundColor: '#E5E9EE' }, style]} onError={() => setFailed(true)} />
    : <View style={[{ backgroundColor: '#E5E9EE', alignItems: 'center', justifyContent: 'center' }, style]}><Text style={{ color: '#486281', fontSize: 11 }}>VoxBazaar</Text></View>
}

export const Price = ({ cents, was, from }: { cents: number; was?: number | null; from?: boolean }) =>
  <Text style={s.price}>{from ? <Text style={{ fontSize: 12, color: C.muted }}>From </Text> : null}{formatCents(cents)}{was != null && was > cents ? <Text style={s.was}>  {formatCents(was)}</Text> : null}</Text>

export const Stars = ({ value, count }: { value: number | null; count?: number }) => value == null ? null
  : <Text style={{ color: C.star, fontSize: 13 }} accessibilityLabel={`Rated ${value} out of 5`}>{'★★★★★'.slice(0, Math.round(value))}<Text style={{ color: '#D0D5DD' }}>{'★★★★★'.slice(Math.round(value))}</Text><Text style={{ color: C.muted }}> {Number(value).toFixed(1)}{count != null ? ` (${count})` : ''}</Text></Text>

export const Verified = () => <View style={s.verified}><Text style={{ color: C.success, fontSize: 11, fontWeight: '700' }}>✓ Verified seller</Text></View>
export const Badge = ({ label, tone = 'default' }: { label: string; tone?: 'default' | 'success' | 'warn' }) =>
  <View style={[s.badge, tone === 'success' && { backgroundColor: C.successBg }, tone === 'warn' && { backgroundColor: '#FFF4E5' }]}><Text style={[s.badgeText, tone === 'success' && { color: C.success }, tone === 'warn' && { color: '#93370D' }]}>{label}</Text></View>

export const Loading = () => <View style={{ padding: 40, alignItems: 'center' }}><ActivityIndicator color={C.blue} size="large" /></View>
export const ErrorView = ({ error, onRetry }: { error: any; onRetry?: () => void }) =>
  <Card style={{ alignItems: 'center', gap: 10 }}><H2>{error?.status === 404 ? 'Not found' : 'Something went wrong'}</H2><Muted>{error?.message}</Muted>{onRetry && <Button title="Try again" onPress={onRetry} variant="outline" />}</Card>
export const Empty = ({ title, body, action }: { title: string; body?: string; action?: ReactNode }) =>
  <Card style={{ alignItems: 'center', gap: 8, paddingVertical: 30 }}><H2>{title}</H2>{body && <Muted style={{ textAlign: 'center' }}>{body}</Muted>}{action}</Card>
export const Alert = ({ message, tone = 'error' }: { message: string; tone?: 'error' | 'success' }) =>
  <View style={[s.alert, tone === 'success' && { backgroundColor: C.successBg, borderColor: '#ABEFC6' }]}><Text style={{ color: tone === 'success' ? C.success : '#912018', fontSize: 13 }}>{message}</Text></View>

export function BottomBar({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets()
  return <View style={[s.bottomBar, { paddingBottom: 10 + insets.bottom }]}>{children}</View>
}

export const s = StyleSheet.create({
  h1: { fontFamily: serif, fontSize: 30, fontWeight: '600', color: C.text, letterSpacing: -0.5 },
  h2: { fontFamily: serif, fontSize: 21, fontWeight: '600', color: C.text },
  eyebrow: { color: C.blue, fontSize: 11, fontWeight: '800', letterSpacing: 1.4, textTransform: 'uppercase' },
  muted: { color: C.muted, fontSize: 13, lineHeight: 20 },
  card: { backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 16, gap: 10 },
  btn: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  btnSmall: { minHeight: 38, paddingHorizontal: 12, borderRadius: 10 },
  btnPrimary: { backgroundColor: C.blue },
  btnDanger: { backgroundColor: C.danger },
  btnOutline: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#6E86A3' },
  btnGhost: { backgroundColor: 'transparent' },
  btnText: { fontSize: 15, fontWeight: '700' },
  label: { fontSize: 13, fontWeight: '700', color: C.text },
  input: { borderWidth: 1, borderColor: '#8497AA', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, backgroundColor: '#fff', color: C.text },
  error: { color: C.danger, fontSize: 12, fontWeight: '600' },
  chip: { borderWidth: 1, borderColor: '#CBD3DC', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: '#fff' },
  chipOn: { backgroundColor: '#E8F0FF', borderColor: C.blue },
  chipText: { fontSize: 13, fontWeight: '600', color: '#344963' },
  price: { fontSize: 16, fontWeight: '800', color: C.text },
  was: { fontSize: 12, color: C.muted, textDecorationLine: 'line-through', fontWeight: '500' },
  verified: { alignSelf: 'flex-start', backgroundColor: C.successBg, borderColor: '#ABEFC6', borderWidth: 1, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  badge: { alignSelf: 'flex-start', backgroundColor: '#EEF3FB', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { color: '#1F4F99', fontSize: 11, fontWeight: '700' },
  alert: { backgroundColor: '#FEF3F2', borderColor: '#FECDCA', borderWidth: 1, borderRadius: 10, padding: 12 },
  bottomBar: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: C.line, paddingHorizontal: 16, paddingTop: 10, flexDirection: 'row', alignItems: 'center', gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
})
