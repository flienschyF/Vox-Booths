'use client'
import { useEffect, useState } from 'react'
import { MapPin, Search } from 'lucide-react'
import { api } from '../api'
import { useResource } from '../lib/useResource'
import { ProductCard } from '../components/Cards'
import { PageIntro } from '../components/Layout'
import { EmptyState, ErrorState, LoadingGrid } from '../components/ui'
import { navigate, withQuery } from '../lib/router'
import { US_STATES } from '@voxbazaar/shared'

const TAGS = [
  ['personalized', 'Personalizable'], ['made-to-order', 'Made to order'], ['free-shipping', 'Free shipping'], ['pickup', 'Local pickup'],
  ['on-sale', 'On sale'], ['vintage', 'Vintage'], ['in-stock', 'In stock'],
]

export function Products({ params }) {
  const filters = {
    q: params.get('q') || '', category: params.get('category') || '', state: params.get('state') || '',
    tags: (params.get('tags') || '').split(',').filter(Boolean), sort: params.get('sort') || 'newest',
  }
  const [term, setTerm] = useState(filters.q)
  useEffect(() => setTerm(filters.q), [filters.q])
  const set = (patch) => navigate(withQuery('/products', { ...filters, ...patch }), { replace: true })
  const categories = useResource(() => api.catalog.categories(), [])
  const result = useResource(() => api.catalog.products({ ...filters, tags: filters.tags.join(',') }), [params.toString()])
  const catName = categories.data?.find((c) => c.slug === filters.category)?.name
  const title = filters.q ? `Results for “${filters.q}”` : filters.state ? `Made in ${US_STATES[filters.state]}` : catName || 'Shop All'

  return <div className="vb-container vb-page">
    <PageIntro eyebrow="Discover & Shop" title={title} description="Handmade, personalized and vintage goods from independent makers across the United States." />
    <div className="vb-global-filters">
      <div className="vb-filter-row"><div className="vb-filter-buttons" aria-label="Filter by category">
        <button onClick={() => set({ category: '' })} aria-pressed={!filters.category} className={'vb-chip ' + (!filters.category ? 'selected' : '')}>All categories</button>
        {(categories.data || []).map((c) => <button key={c.slug} onClick={() => set({ category: c.slug })} aria-pressed={filters.category === c.slug} className={'vb-chip ' + (filters.category === c.slug ? 'selected' : '')}>{c.name}</button>)}
      </div></div>
      <div className="vb-global-controls">
        <form className="vb-inline-search" role="search" onSubmit={(e) => { e.preventDefault(); set({ q: term.trim() }) }}>
          <Search size={18} /><label className="vb-sr-only" htmlFor="products-search">Search products or makers</label>
          <input id="products-search" placeholder="Search products or makers…" value={term} onChange={(e) => setTerm(e.target.value)} />
        </form>
        <label className="vb-global-country"><MapPin size={18} /><span className="vb-sr-only">Ships from</span>
          <select value={filters.state} onChange={(e) => set({ state: e.target.value })}><option value="">Ships from anywhere in the US</option>{Object.entries(US_STATES).map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select>
        </label>
      </div>
      <div className="vb-filter-row"><div className="vb-filter-buttons" aria-label="Refine results">
        {TAGS.map(([id, label]) => { const on = filters.tags.includes(id); return <button key={id} aria-pressed={on} className={'vb-chip ' + (on ? 'selected' : '')} onClick={() => set({ tags: on ? filters.tags.filter((t) => t !== id) : [...filters.tags, id] })}>{label}</button> })}
      </div></div>
    </div>
    <div className="vb-results-line">
      <span aria-live="polite">{result.data ? `${result.data.total} ${result.data.total === 1 ? 'item' : 'items'}` : ' '}</span>
      <label>Sort by <select value={filters.sort} onChange={(e) => set({ sort: e.target.value })}><option value="newest">Newest</option><option value="rating">Top rated</option><option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option></select></label>
    </div>
    {result.loading ? <LoadingGrid /> : result.error ? <ErrorState error={result.error} onRetry={result.reload} />
      : result.data.items.length ? <div className="vb-product-grid">{result.data.items.map((p) => <ProductCard key={p.id} product={p} />)}</div>
      : <EmptyState title="No items match" body="Try another keyword, category or state." action={<button className="vb-button" onClick={() => navigate('/products')}>Clear filters</button>} />}
  </div>
}
