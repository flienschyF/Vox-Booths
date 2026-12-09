/** "Live" pill with an orange dot. Generic: reused by the Bazaar Day pages. */
export function LiveBadge({ label = 'Live', className = '' }: { label?: string; className?: string }) {
  return <span className={'inline-flex items-center gap-1.5 rounded-full bg-surface px-2.5 py-[3px] text-[12px] font-semibold leading-snug text-live-ink  ' + className}>
    <span aria-hidden="true" className="size-2 rounded-full bg-live" />{label}
  </span>
}
