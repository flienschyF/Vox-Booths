import type { Metadata } from 'next'
import type { ReactNode } from 'react'

export const metadata: Metadata = { title: 'Open Your Shop', description: 'Open your own branded booth on VoxBooths. Your Business. Your Booth. Your Marketplace.' }
export default function Layout({ children }: { children: ReactNode }) { return children }
