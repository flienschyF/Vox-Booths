'use client'
import { SellerMessages } from '../../../src/seller/SellerPages'
import { useRoute } from '../../../src/lib/router'
export default function Page() { const { params } = useRoute(); return <SellerMessages /> }
