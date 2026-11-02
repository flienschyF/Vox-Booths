import { HelpPage } from '../../../../src/pages/Help'
const TITLES = { 'buyer-promise': 'Buyer Promise', 'shipping-returns': 'Shipping & returns', 'prohibited-items': 'Prohibited items', 'seller-policy': 'Seller policy', report: 'Report a listing', about: 'About', privacy: 'Privacy', terms: 'Terms', contact: 'Contact' }
export async function generateMetadata({ params }) { const { topic } = await params; return { title: TITLES[topic] || 'Help' } }
export default async function Page({ params }) { const { topic } = await params; return <HelpPage topic={topic} /> }
