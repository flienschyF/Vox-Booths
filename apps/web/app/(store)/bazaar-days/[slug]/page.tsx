import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { BazaarDayPage } from '../../../../src/views/BazaarDays'
import { serverGet } from '../../../../src/lib/server-api'

type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const r = await serverGet('/api/bazaar-days/' + encodeURIComponent(slug))
  if (!r.data) return { title: 'Bazaar Day not found' }
  const d = r.data
  const description = (d.theme || `${d.name}, a Bazaar Day with independent makers on VoxBooths.`).slice(0, 155)
  return { title: d.name, description, alternates: { canonical: `/bazaar-days/${d.slug}` }, openGraph: { title: d.name, description } }
}

export default async function Page({ params }: Props) {
  const { slug } = await params
  const r = await serverGet('/api/bazaar-days/' + encodeURIComponent(slug))
  if (r.notFound || r.data?.status === 'draft') notFound()
  return <BazaarDayPage slug={slug} initial={r.data} />
}
