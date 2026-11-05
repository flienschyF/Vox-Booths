import type { Metadata } from 'next'
import type { ReactNode } from 'react'

export const metadata: Metadata = { title: 'Shop Local Makers', description: 'Discover independent makers in your state, with local pickup where the maker offers it.' }
export default function Layout({ children }: { children: ReactNode }) { return children }
