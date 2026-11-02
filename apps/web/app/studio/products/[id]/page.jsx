'use client'
import { use } from 'react'
import { SellerProductEditor } from '../../../../src/seller/SellerPages'
export default function Page({ params }) { const { id } = use(params); return <SellerProductEditor key={id} id={id} /> }
