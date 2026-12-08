import { Suspense } from 'react'
import { DashboardFrame } from '../../src/components/Guards'
import { LoadingBlock } from '../../src/components/ui'
export const metadata = { title: 'My Shop Dashboard', robots: { index: false } }
// The fallback is what the server sends before the app has loaded: a status message, never a blank page.
// Not converted to dark mode yet: .vb-force-light keeps the page light (see app/globals.css).
export default function StudioLayout({ children }) { return <div className="vb-force-light"><Suspense fallback={<LoadingBlock label="Checking your account…" />}><DashboardFrame>{children}</DashboardFrame></Suspense></div> }
