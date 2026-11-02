'use client'
import { Products } from '../../../src/pages/Products'
import { useRoute } from '../../../src/lib/router'
export default function Page() { const { params } = useRoute(); return <Products params={params} /> }
