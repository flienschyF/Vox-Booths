'use client'
import { use } from 'react'
import { OrderPage } from '../../../../src/views/Checkout'
import { useRoute } from '../../../../src/lib/router'
export default function Page({ params }) { const { id } = use(params); const { params: q } = useRoute(); return <OrderPage key={id} id={decodeURIComponent(id)} params={q} /> }
