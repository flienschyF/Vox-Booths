import type { Metadata } from 'next'
import type { ReactNode } from 'react'

export const metadata: Metadata = { title: 'Checkout', description: 'Check out once; each maker ships their part of your order.' }
export default function Layout({ children }: { children: ReactNode }) { return children }
