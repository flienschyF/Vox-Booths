'use client'
import { use } from 'react'
import { AdminBazaarDayDetail } from '../../../../src/admin/BazaarDays'
export default function Page({ params }: { params: Promise<{ id: string }> }) { const { id } = use(params); return <AdminBazaarDayDetail key={id} id={id} /> }
