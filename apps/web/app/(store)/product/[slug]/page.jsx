import { notFound } from 'next/navigation'
import { ProductPage } from '../../../../src/views/Product'
import { serverGet } from '../../../../src/lib/server-api'

export async function generateMetadata({ params }) {
  const { slug } = await params
  const r = await serverGet('/api/products/' + encodeURIComponent(slug))
  if (!r.data) return { title: 'Item not found' }
  const p = r.data.product
  const description = (p.description || p.title).slice(0, 155)
  return { title: `${p.title} by ${r.data.shop.name}`, description, alternates: { canonical: `/product/${p.slug}` },
    openGraph: { title: p.title, description, images: p.images.slice(0, 1), type: 'website' } }
}

export default async function Page({ params }) {
  const { slug } = await params
  const r = await serverGet('/api/products/' + encodeURIComponent(slug))
  if (r.notFound) notFound()
  const p = r.data?.product
  const jsonLd = p && { '@context': 'https://schema.org', '@type': 'Product', name: p.title, image: p.images, description: p.description, sku: p.id,
    brand: { '@type': 'Brand', name: r.data.shop.name },
    offers: { '@type': 'Offer', priceCurrency: 'USD', price: ((p.salePriceCents ?? p.priceCents) / 100).toFixed(2), availability: p.stock === 0 ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock' },
    ...(p.ratingCount ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: p.ratingAvg, reviewCount: p.ratingCount } } : {}) }
  return <>
    {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />}
    <ProductPage slug={slug} initial={r.data} />
  </>
}
