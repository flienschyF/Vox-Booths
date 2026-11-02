import '../src/index.css'
import '../src/dashboard/dashboard.css'
import '../src/commerce/commerce.css'
import '../src/features/personalizedBooth.css'
import '../src/ux/voxBazaarUX.css'
import '../src/app.css'
import { Providers } from '../src/components/Providers'

const site = process.env.NEXT_PUBLIC_SITE_URL || 'https://voxbazaar.com'

export const metadata = {
  metadataBase: new URL(site),
  title: { default: 'VoxBazaar · Discover something made different', template: '%s · VoxBazaar' },
  description: 'Shop handmade, personalized and vintage goods from independent US makers, or open your own branded booth. Your Business. Your Booth. Your Marketplace.',
  openGraph: { siteName: 'VoxBazaar', type: 'website' },
}
export const viewport = { themeColor: '#F4F4F4', width: 'device-width', initialScale: 1 }

export default function RootLayout({ children }) {
  return <html lang="en">
    <head>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600;9..144,700&family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
    </head>
    <body><Providers>{children}</Providers></body>
  </html>
}
