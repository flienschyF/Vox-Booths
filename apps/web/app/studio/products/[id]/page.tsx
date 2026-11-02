'use client'
import { use } from 'react'
import { SellerProductEditor } from '../../../../src/seller/Products'
export default function Page({ params }: { params: Promise<{ id: string }> }) { const { id } = use(params); return <SellerProductEditor key={id} id={id} /> }
