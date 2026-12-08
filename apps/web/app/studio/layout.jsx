import { Suspense } from 'react'
import { DashboardFrame } from '../../src/components/Guards'
import { LoadingBlock } from '../../src/components/ui'
export const metadata = { title: 'My Shop Dashboard', robots: { index: false } }
// The fallback is what the server sends before the app has loaded: a status message, never a blank page.
export default function StudioLayout({ children }) { return <Suspense fallback={<LoadingBlock label="Checking your account…" />}><DashboardFrame>{children}</DashboardFrame></Suspense> }
