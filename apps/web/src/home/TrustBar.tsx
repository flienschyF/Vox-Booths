import { BadgeCheck, Lock, MessageCircle, ShieldCheck } from 'lucide-react'
import { href } from '../lib/router'

const ITEMS = [
  { icon: BadgeCheck, text: 'Real, reviewed makers' },
  { icon: MessageCircle, text: 'Talk to the maker live' },
  { icon: Lock, text: 'Secure checkout' },
  { icon: ShieldCheck, text: 'Buyer Promise', path: '/help/buyer-promise' },
]

export function TrustBar() {
  return <div className="border-y border-line-warm bg-white">
    <ul aria-label="Why shop here" className="vb-shell scroll-row m-0 flex list-none gap-3 py-3 md:justify-between md:gap-6">
      {ITEMS.map(({ icon: Icon, text, path }) => <li key={text} className="flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-line-warm px-3.5 text-[14px] font-medium text-ink md:border-0 md:px-0">
        <Icon size={18} aria-hidden="true" className="text-vb-blue" />
        {path ? <a href={href(path)} className="text-inherit underline-offset-2 hover:underline">{text}</a> : text}
      </li>)}
    </ul>
  </div>
}
