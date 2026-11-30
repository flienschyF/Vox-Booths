# Motion audit: "sesudah" (26 Nov 2026)

This audit follows [motion-audit-before.md](motion-audit-before.md). All work is on branch `feature/michael-dev`, scoped to `apps/web`.

## Shared tokens (`app/globals.css`)

| Token | Value | Used for |
| --- | --- | --- |
| `--vb-ease` / Tailwind `ease-vb` | `cubic-bezier(0.2, 0, 0, 1)` | every transition and animation below |
| `--vb-duration-fast` | 120ms | colour, border, background on hover/focus |
| `--vb-duration-base` | 200ms | mobile menu, dashboard sidebar, dialogs |
| `--vb-duration-slow` | 300ms (maximum) | image zoom on cards and home tiles |

With reduced motion, all three durations become 0ms.

## Sebelum vs sesudah

| Element | Duration (before → after) | Easing (before → after) | Reduced motion (before → after) | Focus-visible |
| --- | --- | --- | --- | --- |
| Global buttons, links, form fields (`index.css`) | 0.13s → 0.12s (`fast`) | `ease` → `ease-vb` | transition off → 0ms via the central block | 2px `#1B63E0` (unchanged) |
| Dashboard buttons/links (`dashboard.css`) | 0.12s → 0.12s (`fast`) | `ease` → `ease-vb` | transition off → 0ms via the central block | 2px `#1B63E0` (unchanged) |
| Dashboard sidebar slide, ≤900px | 0.2s → 0.2s (`base`) | `ease` → `ease-vb` | transition off → 0ms via the central block | n/a |
| Product card image zoom (`Cards.tsx`) | 0.3s → 0.3s (`slow`), scale 1.03 kept | Tailwind default → `ease-vb` | `motion-reduce:transition-none` (kept) | card outline 2px `vb-blue` (unchanged) |
| Home category/promo image zoom (`Home.tsx`) | 0.3s → 0.3s (`slow`), scale 1.03 kept | Tailwind default → `ease-vb` | `motion-reduce:transition-none` (kept) | 2px `#1B63E0` |
| Mobile menu (`Layout.tsx`) | none → panel slides in/out, backdrop fades, 0.2s (`base`) | none → `ease-vb` | n/a → appears and disappears instantly | 2px `#1B63E0`; focus trap, Escape and focus return unchanged |
| Admin/seller dialogs (`ConfirmDialog`, `CancelDialog`, `.vb-modal`) | none → backdrop fades, box grows 0.97 → 1 on open, 0.2s (`base`) | none → `ease-vb` | n/a → appears instantly | 2px `#1B63E0`; focus handling unchanged |
| Auth inputs (`.vx-input`) | 0.2s (unchanged) | default (unchanged) | own `!important` block → central block | 2px `#1B63E0` (unchanged) |
| Loading spinner (`.vb-spinner`) | 0.8s loop (unchanged) | linear (unchanged) | 2.4s loop → 2.4s loop via the central block | n/a |
| Skeleton loaders (dashboard + `animate-pulse`) | 1.5–2s loop (unchanged) | unchanged | dashboard stopped, home used Tailwind → all stop via the central block | n/a |
| Checkout inputs (`commerce.css`) | n/a | n/a | n/a | `#245fa5` → `var(--vb-blue)` |
| `.vb-bpv-*` booth CSS (unused) | n/a | n/a | own block → central block | `#a1c1ff` 3px → `var(--vb-blue)` 2px |
| Smooth scroll (`html`) | unchanged | unchanged | off (unchanged, now in the central block) | n/a |

**Central reduced-motion block.** One unlayered block at the end of `globals.css` replaces the six scattered rules. Under reduced motion, transitions and one-off animations last `var(--vb-duration-fast)` (0ms), loops play once (so they stop), and smooth scroll is off.

## Commits

| Commit | Change |
| --- | --- |
| `6ef82a6` | Add shared motion tokens and pre-change motion audit |
| `21cf8b6` | Use tokens for global and dashboard transitions |
| `a8c6d51` | Use tokens for product card and home tile image zoom |
| `2b7581c` | Animate mobile menu open and close |
| `a21e312` | Shared dialog entrance motion for admin and seller dialogs |
| `5c2f8c7` | Unify reduced-motion rules; VoxBazaar blue for all focus rings |
| (this commit) | Add this audit and the after screenshots |

## Decisions

- **Dialogs animate in but not out.** Every caller unmounts its dialog directly (`{x && <Dialog/>}`). An exit animation would mean changing each caller to wait 0.2s, which would touch buttons and flows. An instant close also feels quicker for important actions such as refunds and cancellations.
- **The spinner keeps turning slowly under reduced motion** (one turn per 2.4s) instead of stopping. A frozen spinner looks like a crash. It already has a text label ("Loading…") for screen readers.
- **Skeleton loaders stop pulsing** under reduced motion; a static grey block is still a clear placeholder.
- **The mobile menu closes with the same motion it opens with.** It stays mounted for 0.2s while sliding out, without pointer events and hidden from assistive tech.
- **The `.vb-bpv-*` booth CSS is not used by any component.** The real booth editor is `src/seller/Booth.tsx` (Tailwind) and already uses the blue global focus ring. The colour fix there is harmless but has no visible effect; the unused CSS could be removed in a separate clean-up.

## Re-check after the API and database are running

These areas were tested with mock markup that uses the same classes, because they need a logged-in session or API data:

- [ ] **Real product cards:** hover zoom (0.3s, `ease-vb`) and the Tab outline around the card.
- [ ] **My Shop Dashboard / Marketplace Admin:** button hover, sidebar slide at ≤900px, skeleton loaders, and dialogs (refund, seller actions, listings, reports, reviews, cancel order).
- [ ] **Booth editor** (`/studio` booth page): Tab through fields, the upload button and save.
- [ ] **Checkout:** Tab through the address fields and the pay button.
- [ ] Repeat each check with the OS "reduce motion" setting on.

## Screenshots (`docs/motion-audit-after/`)

| File | Shows |
| --- | --- |
| `menu-hp-sedang-membuka.png`, `menu-hp-terbuka.png` | Mobile menu sliding in, and fully open (390px) |
| `dialog-hp-awal-muncul.png`, `dialog-desktop-muncul-penuh.png` | Dialog at the first frame (0.97, transparent backdrop) and fully shown |
| `fokus-home-desktop.png` | Focus ring on the header logo link |
| `fokus-kartu-produk.png` | Focus ring around a product card (mock) |
| `fokus-menu-hp-reduced.png` | Focus ring in the mobile menu, reduced motion |
| `fokus-dialog-hp.png` | Focus ring on a dialog button |
| `fokus-booth-desktop.png`, `fokus-booth-upload-hp.png` | Booth editor save button and upload button (Booth.tsx markup) |
| `fokus-checkout-hp.png`, `fokus-checkout-tombol-desktop.png` | Checkout field and pay button (Checkout.tsx markup) |
