import { notFound } from 'next/navigation'
import { ShopPage } from '../../../../src/pages/Shop'
import { serverGet } from '../../../../src/lib/server-api'

export async function generateMetadata({ params }) {
  const { slug } = await params
  const r = await serverGet('/api/shops/' + encodeURIComponent(slug))
  if (!r.data) return { title: 'Shop not found' }
  const s = r.data.shop
  const description = (s.tagline || s.story || `${s.name}, an independent maker in ${s.city}, ${s.state}.`).slice(0, 155)
  return { title: `${s.name} · ${s.city}, ${s.state}`, description, alternates: { canonical: `/shop/${s.slug}` }, openGraph: { title: s.name, description, images: [s.cover || s.logo].filter(Boolean) } }
}

export default async function Page({ params }) {
  const { slug } = await params
  const r = await serverGet('/api/shops/' + encodeURIComponent(slug))
  if (r.notFound) notFound()
  return <ShopPage slug={slug} initial={r.data} />
}
