'use client'
import { SellerOverview } from '../../src/seller/Overview'
import { useRoute } from '../../src/lib/router'
export default function Page() { const { params } = useRoute(); return <SellerOverview params={params} /> }
