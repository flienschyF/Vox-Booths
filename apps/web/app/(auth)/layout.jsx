import { Suspense } from 'react'
export const metadata = { title: 'Account', robots: { index: false } }
export default function AuthLayout({ children }) { return <Suspense fallback={null}>{children}</Suspense> }
