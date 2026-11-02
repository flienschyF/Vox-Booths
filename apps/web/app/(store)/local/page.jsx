'use client'
import { Local } from '../../../src/views/Shop'
import { useRoute } from '../../../src/lib/router'
export default function Page() { const { params } = useRoute(); return <Local params={params} /> }
