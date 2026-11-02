import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { StripeProvider } from '@stripe/stripe-react-native'
import { SessionProvider, CartProvider } from '../src/state'
import { C, serif } from '../src/ui'

export default function RootLayout() {
  return <SafeAreaProvider>
    <StripeProvider publishableKey={process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY || 'pk_test_placeholder'} merchantIdentifier="merchant.com.voxlumedia.voxbazaar" urlScheme="voxbazaar">
      <SessionProvider><CartProvider>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerTintColor: C.blue, headerTitleStyle: { fontFamily: serif, color: C.text }, contentStyle: { backgroundColor: C.bg }, headerBackTitle: 'Back' }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="product/[slug]" options={{ title: '' }} />
          <Stack.Screen name="shop/[slug]" options={{ title: '' }} />
          <Stack.Screen name="checkout" options={{ title: 'Checkout' }} />
          <Stack.Screen name="order/[id]" options={{ title: 'Order' }} />
          <Stack.Screen name="messages" options={{ title: 'Messages' }} />
          <Stack.Screen name="studio/product" options={{ title: 'Product', presentation: 'modal' }} />
        </Stack>
      </CartProvider></SessionProvider>
    </StripeProvider>
  </SafeAreaProvider>
}
