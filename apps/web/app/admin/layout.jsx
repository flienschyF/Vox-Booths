import { Suspense } from 'react'
import { DashboardFrame } from '../../src/components/Guards'
export const metadata = { title: 'Marketplace Admin', robots: { index: false } }
export default function AdminLayout({ children }) { return <Suspense fallback={null}><DashboardFrame admin>{children}</DashboardFrame></Suspense> }
