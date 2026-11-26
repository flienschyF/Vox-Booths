# Motion audit: "sebelum" (26 Nov 2026)

Snapshot of every `transition`, `animation`, `prefers-reduced-motion` and `focus-visible` in `apps/web`, taken before shared motion tokens were applied. Tokens were added to `app/globals.css` but no component uses them yet.

## Transitions

| File | Element | Property | Duration | Easing |
| --- | --- | --- | --- | --- |
| `src/index.css:2` | all `button, a, input, select, textarea` | color, background, border-color, box-shadow | 0.13s | default (ease) |
| `src/dashboard/dashboard.css:4` | buttons and links in `.vb-dash-shell` (My Shop Dashboard / Marketplace Admin) | background, color, border-color | 0.12s | ease |
| `src/dashboard/dashboard.css:39` | `.vb-dash-sidebar` (phone/tablet slide-in, ≤900px) | transform | 0.2s | ease |
| `src/ux/voxBazaarUX.css:174` | `.vx-input` (sign-in / account forms) | border-color, box-shadow | 0.2s | default |
| `src/components/Cards.tsx:44` | product card image, zoom on hover (`scale 1.03`) | transform | 0.3s (`duration-300`) | Tailwind default |
| `src/views/Home.tsx:87,94` | category / promo tile image, zoom on hover | transform | 0.3s | Tailwind default |
| `src/components/Layout.tsx:178` | phone search bar collapse while scrolling | grid-template-rows | 0.2s (`duration-200`) | Tailwind default |

## Animations

| File | Element | Duration |
| --- | --- | --- |
| `src/app.css:6-7` | `.vb-spinner` (`vb-spin`) | 0.8s linear, infinite |
| `src/dashboard/dashboard.css:44` | dashboard loading skeletons (`vb-pulse`) | 1.5s and 1.6s ease-in-out, infinite alternate |
| `html` (`src/index.css:2`) | `scroll-behavior: smooth` | browser-defined |

## prefers-reduced-motion

| File | Effect |
| --- | --- |
| `src/index.css:6` | turns off smooth scrolling and form/link transitions |
| `src/app.css:8` | slows the spinner to 2.4s (does not stop it) |
| `src/dashboard/dashboard.css:41,44` | turns off sidebar/button transitions and skeleton pulse |
| `src/features/personalizedBooth.css:93` | turns off transitions in the booth editor and public booth |
| `src/ux/voxBazaarUX.css:363-368` | turns off all transitions and animations on auth pages (`!important`) |
| Tailwind `motion-reduce:transition-none` | product card, home tiles, phone search bar |

## focus-visible

- `src/index.css:2`: global outline in `--vb-blue`, offset 3px
- `src/dashboard/dashboard.css:5`: dashboard controls
- `src/ux/voxBazaarUX.css:181-184`: auth inputs, buttons, password toggle, links
- `src/features/personalizedBooth.css:15`: booth editor fields and buttons (3px outline)
- `src/components/Cards.tsx:42`: product card outline when its link has focus (`has-[a:focus-visible]`)

## Components without motion

- **Mobile menu** (`Layout.tsx:96-97`, `role="dialog"`): opens and closes instantly, with no transition on the panel or backdrop.
- **Bag** is a page (`/cart`), not a drawer, so it has no open/close motion.
- **Dialogs** in `src/admin/*` and `src/seller/Orders.tsx`: no transition was found.

## Findings

- There are five durations (0.12s, 0.13s, 0.2s, 0.3s, 0.8s and up) and several easings, with no shared tokens.
- Reduced-motion handling is inconsistent: the spinner only slows down, while other components stop moving entirely.

## Screenshots

Hover button (normal/hover), mobile menu dialog, Bag (`/cart`). Product card hover could not be captured because the API is not running locally, so no products load.
