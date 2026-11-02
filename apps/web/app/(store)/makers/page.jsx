'use client'
import { Makers } from '../../../src/pages/Shop'
import { useRoute } from '../../../src/lib/router'
export default function Page() { const { params } = useRoute(); return <Makers params={params} /> }
