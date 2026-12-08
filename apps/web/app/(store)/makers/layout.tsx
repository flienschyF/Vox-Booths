import type { Metadata } from 'next'
import type { ReactNode } from 'react'

export const metadata: Metadata = { title: 'Meet the Makers', description: 'Meet the independent makers and small businesses behind every VoxBooths booth.' }
export default function Layout({ children }: { children: ReactNode }) { return children }
