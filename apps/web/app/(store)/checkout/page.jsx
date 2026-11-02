'use client'
import { CheckoutPage } from '../../../src/pages/Checkout'
import { useRoute } from '../../../src/lib/router'
export default function Page() { const { params } = useRoute(); return <CheckoutPage /> }
