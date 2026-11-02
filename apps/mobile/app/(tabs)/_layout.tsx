import { Tabs } from 'expo-router'
import { Text } from 'react-native'
import { useSession, useCart } from '../../src/state'
import { C, serif } from '../../src/ui'

const icon = (glyph: string) => ({ color }: { color: string }) => <Text style={{ color, fontSize: 18 }}>{glyph}</Text>

/** Tabs adapt to the signed-in role: buyers shop; sellers also get My Shop; staff also get Admin. */
export default function TabsLayout() {
  const { user } = useSession()
  const { count } = useCart()
  return <Tabs screenOptions={{ tabBarActiveTintColor: C.blue, tabBarInactiveTintColor: '#6B7A90', headerTitleStyle: { fontFamily: serif, color: C.text }, tabBarLabelStyle: { fontSize: 11, fontWeight: '600' } }}>
    <Tabs.Screen name="index" options={{ title: 'Home', headerTitle: 'VoxBazaar', tabBarIcon: icon('⌂') }} />
    <Tabs.Screen name="browse" options={{ title: 'Shop', headerTitle: 'Shop All', tabBarIcon: icon('▦') }} />
    <Tabs.Screen name="bag" options={{ title: 'Bag', headerTitle: 'Your bag', tabBarIcon: icon('◍'), tabBarBadge: count > 0 ? count : undefined }} />
    <Tabs.Screen name="studio" options={{ title: 'My Shop', headerTitle: 'My Shop Dashboard', tabBarIcon: icon('▤'), href: user?.role === 'seller' ? undefined : null }} />
    <Tabs.Screen name="admin" options={{ title: 'Admin', headerTitle: 'Marketplace Admin', tabBarIcon: icon('◆'), href: user?.role === 'admin' ? undefined : null }} />
    <Tabs.Screen name="account" options={{ title: user ? 'Account' : 'Sign in', headerTitle: user ? 'Your account' : 'Sign in', tabBarIcon: icon('◉') }} />
  </Tabs>
}
