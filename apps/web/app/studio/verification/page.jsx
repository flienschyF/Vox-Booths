'use client'
import { SellerVerification } from '../../../src/seller/SellerPages'
import { useRoute } from '../../../src/lib/router'
export default function Page() { const { params } = useRoute(); return <SellerVerification /> }
