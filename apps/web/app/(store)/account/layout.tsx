import type { Metadata } from 'next'
import type { ReactNode } from 'react'

export const metadata: Metadata = { title: 'Your account', description: 'Your VoxBazaar orders, saved items and messages.' }
export default function Layout({ children }: { children: ReactNode }) { return children }
