import type { MetadataRoute } from 'next'

// Installable web app manifest, served at /manifest.webmanifest and linked from every page by Next.js. Icons are made
// from the logo master (public/images/voxbooths-logo.png) by scripts/generate-pwa-icons.mjs. There is no service worker: no offline mode.
export const THEME_COLOR = '#1B63E0' // --vb-blue

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'VoxBooths',
    short_name: 'VoxBooths',
    description: 'A US marketplace where independent makers open their own branded booth.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#FFFFFF',
    theme_color: THEME_COLOR,
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
