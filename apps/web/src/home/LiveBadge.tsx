/** "Live" pill with an orange dot. Generic: reused by the Bazaar Day pages. */
export function LiveBadge({ label = 'Live', className = '' }: { label?: string; className?: string }) {
  return <span className={'inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[12px] font-bold leading-none text-live-ink shadow-[0_0_0_1px_var(--color-line-warm)] ' + className}>
    <span aria-hidden="true" className="size-2 rounded-full bg-live" />{label}
  </span>
}
