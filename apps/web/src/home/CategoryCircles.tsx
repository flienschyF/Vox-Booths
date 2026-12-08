import { Tag } from 'lucide-react'
import { Media } from '../components/Cards'
import { href } from '../lib/router'
import type { HomeCategory } from './types'
import { focusRing, ScrollRow } from './ui'

export function CategoryCircles({ categories }: { categories: HomeCategory[] }) {
  return <ScrollRow label="Categories" className="gap-4 md:grid md:grid-cols-6 md:gap-5">
    {categories.map((c) => <li key={c.slug} className="w-[96px] shrink-0 snap-start md:w-auto">
      <a href={href('/products?category=' + c.slug)} className={'group flex flex-col items-center gap-2.5 rounded-2xl text-center text-ink no-underline ' + focusRing}>
        <Media src={c.image} alt="" className="aspect-square w-full overflow-hidden rounded-full border border-line-warm bg-cream transition-transform duration-(--vb-duration-slow) ease-vb group-hover:scale-[1.03] motion-reduce:transition-none"
          fallback={<div className="grid size-full place-items-center bg-cream" aria-hidden="true"><Tag size={24} strokeWidth={1.5} className="text-ink-2" /></div>} />
        <span className="text-[14px] font-semibold leading-tight group-hover:underline">{c.name}</span>
      </a>
    </li>)}
  </ScrollRow>
}
