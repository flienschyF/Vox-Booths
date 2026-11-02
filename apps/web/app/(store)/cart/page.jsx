'use client'
import { CartPage } from '../../../src/pages/Cart'
import { useRoute } from '../../../src/lib/router'
export default function Page() { const { params } = useRoute(); return <CartPage /> }
