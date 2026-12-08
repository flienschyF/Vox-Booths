# VoxBooths design brief (buyer UI)

All UI work follows this brief. It extends the existing look (CLAUDE.md, "Web conventions"); it does not redesign it.

## Goal

A launch-ready buyer homepage that feels editorial and warm: a real marketplace of people, not a generic
"AI template" landing page. Every section should say who makes things, where, and when they are live.

## Design reference

VoxBooths homepage canvas: "Versi 2 — Editorial" (desktop) and "Versi 2 — HP 390 px" (phone).
Screenshots and link are to be attached by the product team; until then this brief is the source of truth.

## Colors

All colours are CSS variable tokens in `apps/web/app/globals.css` (`@theme`, light values) with dark values in the
`html.dark` block below it. Tailwind utilities use the tokens (`text-ink`, `bg-cream`, …). Components never hard-code
hex colours: add a token instead. The legacy (pre-Tailwind) stylesheets use generated `--lc-*` variables
(`apps/web/src/legacy-colors.css`), whose light values are the original colours.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `surface` | #FFFFFF | #111A29 | Page and card background (`bg-surface`, was `bg-white`) |
| `canvas` | #F4F4F4 | #0B1220 | Grey store background |
| `cream` | #F5F1EA | #1D1913 | Hero band, sell band, warm sections; the photo fades end in it |
| `cream-2` | #FBF9F5 | #1A1712 | Very light cream cards (newsletter, Bazaar Day cards) |
| `sand`, `sand-2`, `photo` | #E6DCCD, #EFE6D9, #EAE5DF | #2E2820, #2A241D, #2A251F | Image placeholders |
| `navy` | #0B1A30 | #070D18 | Top bar, footer, highlighted Bazaar Day card (dark in both modes) |
| `on-navy`, `on-navy-live` | #C9D3E2, #FFB27A | same | Text on navy |
| `heading` | #0B1A30 | #F6F1E8 | Headings and strong text (was `text-navy`) |
| `ink` | #142033 | #EEE8DF | Body text |
| `ink-2` | #4F483F | #CBC1B3 | Secondary text |
| `ink-3` | #3D372F | #DCD3C6 | Warm body text on cream |
| `muted` | #4E5F78 | #A8B3C2 | Muted text |
| `line`, `line-warm` | #DCE2EA, #ECE7DF | #2B3748, #352E26 | Borders and dividers |
| `outline` | #8497AA | #75869B | Field and outline-button borders (3:1) |
| `btn`, `on-btn` | #0B1A30, #FFFFFF | #F1EBE1, #0B1A30 | Primary pill (navy in light, warm off-white in dark) |
| `live` | #F26B1D | #FF7A33 | Live dot and live border (decorative only) |
| `live-ink` | #C2410C | #FF9B5E | "Live" / "Open now" text |
| `clay-ink` | #8A4B1C | #E2A774 | Eyebrow labels ("NEXT BAZAAR DAY", "FOR MAKERS") |
| `vb-blue` | #1B63E0 | #1B63E0 | Blue button fill (white text) and focus ring |
| `vb-accent` | #1B63E0 | #7FB0FF | Blue used as text (eyebrows, icons) |
| `vb-link` | #155CBD | #8AB8FF | Text links |
| `success`, `warn`, `danger`, `star` | #0F7A4A, #8A5A00, #B42335, #B7791F | #5BD39A, #F0C060, #FF8A96, #F2B84B | Status text (each has a `-wash` background) |

Rules:
- `live` (#F26B1D / #FF7A33) is decorative only; any orange text uses `live-ink`.
- Every text pair meets WCAG AA in both modes. The dark values were measured from rendered pixels on the buyer pages
  at 390 and 1440 px (2,076 text elements, lowest 5.26:1).

## Dark mode

- Light / Dark / System. System (the default) follows `prefers-color-scheme`, live. The toggle is in the account menu
  and in the phone slide-out menu; the choice is stored in `localStorage` (`voxbazaar-theme`; System stores nothing).
- No flash and no hydration errors: a small inline script in `<head>` (`src/lib/theme.ts`) sets the `dark` class on
  `<html>` before first paint. React code never reads `localStorage` during render.
- Dark surfaces are deep navy/charcoal, text is warm off-white, cream sections become a dark warm surface.
- Photos and images are never inverted or filtered. The hero and sell band photo fades end in the dark `cream`, with no
  hard edge.
- Logo: on dark surfaces the V mark is shown (as `<Brand onDark />`), because the wordmark is dark navy.
- My Shop Dashboard and Marketplace Admin are not converted yet: their layouts carry `.vb-force-light`, which keeps
  the whole page light even when dark mode is on.
- Emails are not affected: they stay light.
- Use `dark:` utilities only for the rare case a token can't express (they respect `.vb-force-light`).

## Type

- Fraunces 400 for section headings: 34px desktop / 26px phone. Hero heading: 60px desktop / 36px phone.
- Inter for everything else.
- Minimum text size 13px. 12px is allowed only for badges.

## Rules

- No emoji in the UI.
- No stock-photo hero: the hero shows a real maker from the platform.
- No gradients, EXCEPT the photo fade into cream in the hero and the sell band (nowhere else; in dark mode they fade into the dark cream). No glassmorphism, no heavy shadows.
- Cards are rounded 12–16px. Buttons are pills (`rounded-full`).
- Tap targets are at least 44 x 44px.
- Contrast meets WCAG AA (4.5:1 body, 3:1 large text and UI parts).
- Every image has alt text (`alt=""` only when the image sits next to its own visible title).
- Product images are 1:1.
- Keyboard focus is always visible (2px `vb-blue` outline, 2px offset).
- Prices come formatted from the backend (integer cents); the UI never computes or invents a price.

## Homepage section order (Voxlumedia plan)

1. Top bar: "Every booth is open 24/7 · Makers go live during their own store hours"
2. Header (all buyer pages): logo, Shop All, Bazaar Days, Meet the Makers, Shop Local Makers, search, Saved, Bag, Sign in
   (account menu when signed in), Open Your Shop (My Shop / Marketplace Admin for sellers and staff). From 1280px the
   main nav is in the top row; below 1280px it leads the second row. The category links always sit in that second row.
   The full search field shows at 768–1279px and from 1440px; at 1280–1439px and on phones a search button opens it.
   Phone: menu button, logo, search, Bag; everything else is in the slide-out menu (left, focus trap, Esc closes).
   "Bazaar Days" points to `/#bazaar-days` until a `/bazaar-days` page exists (`BAZAAR_DAYS_PATH` in `Layout.tsx`).
3. Hero = Next Bazaar Day: eyebrow date, event name, short text, countdown (days, hours, booths),
   "10 am – 4 pm ET", buttons Remind me / Add to calendar / See the booth map; right side maker photo
   with a small "<Maker> is live · Walk in" card. The maker photo is ONE full-bleed background for the
   whole hero (edge to edge, full height, subject in the right ~60%, `next/image` with `priority`). From
   640px a horizontal overlay fades it into cream behind the text: solid cream 0–30%, soft transition
   ~30–55%, transparent from ~60% (stronger cream on tablet so text stays AA). No box, panel or seam.
   Phone: photo full width on top, a short vertical fade into cream, text below on cream.
4. Trust bar: Real, reviewed makers · Talk to the maker live · Secure checkout · Buyer Promise
5. Open now: up to 3 live booth cards (orange border, Live badge, maker, activity · state) and a
   "Booth closed? It still sells 24/7" card
6. This month's Bazaar Days (4 cards, next one highlighted navy) and a Store hours today list
7. Shop by category (round images)
8. Fresh from the makers: product cards with Live badge (only if the maker is live), heart, Quick view,
   rating (count), ships-from state, price, Ready to ship / Made to order
9. Meet the makers: cover, avatar, name, Live or "Opens <time>", state, tagline, 3 product thumbnails
10. New makers this month (row of avatars)
11. Sell band: a rounded cream card. Left: eyebrow "For makers", heading "Open your booth. Sell live.", the copy
    "A store open 24/7, your own live store hours, and promoted Bazaar Days every month. We help you set up." and a
    "Become a Founding Maker →" pill. Right ~45%: a maker-at-work photo that fades softly into the cream (same technique
    as the hero, no hard edge). Phone: photo on top with a short vertical fade, text below. No pricing or offer text
    until Voxlumedia approves it, and never visible "[…]" placeholders.
12. Newsletter "Never miss a Bazaar Day": a bordered, very light cream card below the sell band (at least 32px
    apart, 64px before the footer), with faint leaf line-art in the bottom-left and top-right corners (decorative,
    aria-hidden, never lowering text contrast below AA)
13. Dark footer (navy, all buyer pages): V mark + "VoxBooths" + one line; Shop / Sell / Help / Account columns; payment
    chips (Visa, Mastercard, Amex, Apple Pay, Google Pay); "United States · USD"; © with About, Terms, Privacy. Phone: 2-column grid.

## Phone (< 640px)

- Stacked hero, photo on top; full-width Remind me button.
- Horizontal scroll rows for trust chips, Open now, categories, makers and new makers.
- 2-column product grid.
- Bazaar Days as a 4-row list.
- Sticky bottom nav below 640px on buyer pages (not on product pages, which have a buy bar, and never in /studio or /admin):
  Home, Shop, Live, Saved, Account. Live points to `/#open-now` until a Live page exists (`LIVE_PATH`). Active tab: navy,
  bold, with a bar on top. The footer leaves room for it.

## Components

Small, typed, props-only components in `apps/web/src/home/` (`LiveBadge`, `BoothCard` are generic and
will be reused by the Bazaar Day pages). Data that has no API yet lives in one module,
`apps/web/src/lib/mocks/bazaarDay.ts`, behind `getHomepageBazaarData()`.

## Official terms

Use the terms in CLAUDE.md (Shop All, Meet the Makers, Open Your Shop, My Shop Dashboard, …).
