import { Media } from '../components/Cards'
import { href } from '../lib/router'
import { LiveBadge } from './LiveBadge'

export interface BoothCardProps {
  slug: string
  name: string
  cover?: string | null
  logo?: string | null
  /** e.g. "Glazing mugs". */
  activity?: string
  /** Two-letter state code. */
  state?: string
  live?: boolean
  /** Text for the action, defaults to "Walk in" when live and "Visit booth" otherwise. */
  actionLabel?: string
}

/** A maker's booth. Generic: used on the homepage and, later, on the Bazaar Day pages. */
export function BoothCard({ slug, name, cover, logo, activity, state, live = false, actionLabel }: BoothCardProps) {
  return <article className={'group relative flex h-full flex-col overflow-hidden rounded-2xl border-2 bg-white has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-vb-blue ' + (live ? 'border-live' : 'border-line-warm')}>
    <div className="relative">
      <Media src={cover} alt="" className="aspect-[16/10] w-full bg-photo" />
      {live && <LiveBadge className="absolute left-3 top-3" />}
    </div>
    <div className="flex flex-1 items-center gap-3 p-4">
      <Media src={logo} alt="" className="size-11 shrink-0 overflow-hidden rounded-full border border-line-warm bg-cream" />
      <div className="min-w-0 flex-1">
        <h3 className="m-0 truncate text-[16px] font-semibold text-ink">
          <a href={href('/shop/' + slug)} className="text-inherit no-underline outline-none after:absolute after:inset-0 after:content-[''] group-hover:underline">{name}</a>
        </h3>
        <p className="m-0 mt-0.5 truncate text-[13px] text-ink-2">{[activity, state].filter(Boolean).join(' · ')}</p>
      </div>
      <span aria-hidden="true" className="shrink-0 text-[14px] font-semibold text-vb-blue">{actionLabel || (live ? 'Walk in' : 'Visit booth')}</span>
    </div>
  </article>
}

