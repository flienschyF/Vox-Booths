import type { Metadata } from 'next'
import type { ReactNode } from 'react'

export const metadata: Metadata = { title: 'Shop All', description: 'Shop handmade, personalized and vintage goods from independent makers across the United States.' }
export default function Layout({ children }: { children: ReactNode }) { return children }
