'use client'
import { SellerProductEditor } from '../../../../src/seller/SellerPages'
import { useRoute } from '../../../../src/lib/router'
export default function Page() { const { params } = useRoute(); return <SellerProductEditor key="new" /> }
