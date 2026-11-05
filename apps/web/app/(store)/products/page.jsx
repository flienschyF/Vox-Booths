'use client'
import { Products } from '../../../src/views/Products'
import { useRoute } from '../../../src/lib/router'
export default function Page() { const { params } = useRoute(); return <Products params={params} /> }
