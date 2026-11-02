export default function robots() {
  const site = process.env.NEXT_PUBLIC_SITE_URL || 'https://voxbazaar.com'
  return { rules: [{ userAgent: '*', allow: '/', disallow: ['/studio', '/admin', '/account', '/checkout', '/cart', '/orders', '/api'] }], sitemap: `${site}/sitemap.xml` }
}
