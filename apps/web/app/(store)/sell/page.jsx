'use client'
import { SellPage } from '../../../src/pages/Sell'
import { useRoute } from '../../../src/lib/router'
export default function Page() { const { params } = useRoute(); return <SellPage /> }
