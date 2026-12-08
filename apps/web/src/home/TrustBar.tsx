import { Lock, ShieldCheck, UserRound, Video } from 'lucide-react'
import { href } from '../lib/router'

const ITEMS = [
  { icon: UserRound, title: 'Real, reviewed makers', short: 'Reviewed makers', sub: 'Every shop is checked' },
  { icon: Video, title: 'Talk to the maker live', short: 'Talk to the maker', sub: 'During store hours' },
  { icon: Lock, title: 'Secure checkout', short: 'Secure checkout', sub: 'One payment, many makers' },
  { icon: ShieldCheck, title: 'Buyer Promise', short: 'Buyer Promise', sub: 'Help if something goes wrong', path: '/help/buyer-promise' },
]

/** Phone: a scrolling row of chips. From md: a card that overlaps the bottom of the hero. */
export function TrustBar() {
  return <>
    <ul aria-label="Why shop here" className="scroll-row m-0 flex list-none gap-2 border-b border-line-warm px-4 py-3.5 md:hidden">
      {ITEMS.map(({ short, path }) => <li key={short} className="shrink-0 whitespace-nowrap rounded-full border border-line-warm px-3 py-1.5 text-[13px] text-heading">
        {path ? <a href={href(path)} className="text-inherit no-underline hover:underline">{short}</a> : short}
      </li>)}
    </ul>
    <div className="relative mx-auto -mt-7 hidden max-w-[1100px] px-6 md:block">
      <ul aria-label="Why shop here" className="m-0 grid list-none grid-cols-2 rounded-2xl border border-line-warm bg-surface p-0 shadow-[0_8px_24px_rgba(11,26,48,.06)] lg:grid-cols-4">
        {ITEMS.map(({ icon: Icon, title, sub, path }) => <li key={title} className="flex items-center gap-3 px-5 py-[18px]">
          <Icon size={22} strokeWidth={1.6} aria-hidden="true" className="shrink-0 text-heading" />
          <div>
            <p className="m-0 text-[14px] font-semibold text-heading">{path ? <a href={href(path)} className="text-inherit no-underline hover:underline">{title}</a> : title}</p>
            <p className="m-0 text-[13px] text-ink-2">{sub}</p>
          </div>
        </li>)}
      </ul>
    </div>
  </>
}
