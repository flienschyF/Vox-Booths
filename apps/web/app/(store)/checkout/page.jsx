'use client'
import { CheckoutPage } from '../../../src/views/Checkout'
import { useRoute } from '../../../src/lib/router'
export default function Page() { const { params } = useRoute(); return <CheckoutPage /> }
