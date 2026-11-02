import { Suspense } from 'react'
import { DashboardFrame } from '../../src/components/Guards'
export const metadata = { title: 'My Shop Dashboard', robots: { index: false } }
export default function StudioLayout({ children }) { return <Suspense fallback={null}><DashboardFrame>{children}</DashboardFrame></Suspense> }
