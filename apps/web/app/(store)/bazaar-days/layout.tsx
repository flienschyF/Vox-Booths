import type { Metadata } from 'next'
import type { ReactNode } from 'react'

export const metadata: Metadata = { title: 'Bazaar Days', description: 'Market days with independent makers on VoxBooths: walk the booths, talk to the makers and shop pieces straight from their studios.' }
export default function Layout({ children }: { children: ReactNode }) { return children }
