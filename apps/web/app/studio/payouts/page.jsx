'use client'
import { SellerPayouts } from '../../../src/seller/SellerPages'
import { useRoute } from '../../../src/lib/router'
export default function Page() { const { params } = useRoute(); return <SellerPayouts /> }
