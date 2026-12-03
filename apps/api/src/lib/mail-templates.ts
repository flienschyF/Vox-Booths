// Every transactional email the API sends. Each function returns [subject, html] for sendMail(to, ...mail.x(...)).
// The wording is unchanged from the original inline templates; only the escaping of user-supplied values is new.
import { formatCents, STAFF_ROLE_LABEL } from '@voxbazaar/shared'
import { env } from './env'
import { mailLayout } from './services'
import { html, joinHtml, safeHtml } from './mail-html'

type Mail = [subject: string, html: string]
const SHOP_STATUS_MESSAGE: Record<string, (slug: string, reason: string) => ReturnType<typeof html>> = {
  approved: (slug) => html`Your booth is live at ${env.webUrl}/shop/${encodeURIComponent(slug)}.`,
  rejected: (_slug, reason) => html`Your application was not approved: ${reason}`,
  suspended: (_slug, reason) => html`Your shop has been suspended: ${reason}`,
  pending: () => html`Your shop is back under review.`,
}

export const mail = {
  /** admin.ts, PATCH /api/admin/sellers/:id */
  shopStatus: (shop: { name: string; slug: string }, status: string, reason: string): Mail => {
    const message = SHOP_STATUS_MESSAGE[status]?.(shop.slug, reason) ?? html``
    return [`VoxBazaar: ${shop.name} ${status}`, mailLayout(`Shop ${status}`, html`<p>${safeHtml(message)}</p>`)]
  },
  /** admin.ts, PATCH /api/admin/products/:id */
  listingRemoved: (title: string, reason: string): Mail =>
    [`Listing removed: ${title}`, mailLayout('A listing was removed', html`<p>“${title}” was removed: ${reason}. Reply to this email to appeal.</p>`)],
  /** admin.ts, PATCH /api/admin/products/:id with images */
  listingPhotosChanged: (title: string, count: number): Mail =>
    [`Photos updated: ${title}`, mailLayout('Marketplace Admin updated your listing photos', html`<p>The photos of “${title}” were changed by VoxBazaar Marketplace Admin. The listing now has ${String(count)} photo${count === 1 ? '' : 's'}. Reply to this email if you have questions.</p>`)],
  /** admin.ts, POST /api/admin/orders/:id/refunds */
  refundIssued: (vendorOrderId: string, amountCents: number): Mail =>
    [`Refund issued for ${vendorOrderId}`, mailLayout('Refund issued', html`<p>We refunded ${formatCents(amountCents)} to your original payment method. It can take 5–10 business days to appear.</p>`)],
  /** admin.ts, POST /api/admin/staff */
  staffWelcome: (staffRole: string, existing: boolean): Mail => ['You were added to VoxBazaar Marketplace Admin', mailLayout('Welcome to the team', joinHtml([
    html`<p>You now have ${STAFF_ROLE_LABEL[staffRole as 'support']} access to Marketplace Admin.</p>`,
    html`<p>Before you can use it, you must set up a second factor (an authenticator app). Your Super Admin will give you a one-time enrollment token in person or through another private channel. VoxBazaar never sends it by email.</p>`,
    html`<p>Then sign in at <a href="${env.webUrl}/login">${env.webUrl}/login</a>${existing ? '' : ' with the temporary password you were given'} and enter your authenticator code.</p>`,
  ]))],
  /** auth.ts, POST /api/auth/register */
  welcome: (fullName: string): Mail => ['Welcome to VoxBazaar', mailLayout('Welcome to VoxBazaar', html`<p>Hi ${fullName}, your account is ready.</p>`)],
  /** mfa.ts, POST /api/admin/mfa/confirm */
  mfaEnrolled: (at: Date): Mail => ['A new authenticator was set up on your VoxBazaar staff account', mailLayout('New authenticator',
    html`<p>A new authenticator was set up at ${at.toUTCString()}.</p><p>If this wasn't you, contact your Super Admin right away.</p>`)],
  /** orders.ts, notifyPaid (buyer) */
  orderConfirmed: (order: { id: string; accessKey: string; totalCents: number; makers: number }): Mail => {
    const link = `${env.webUrl}/orders/${encodeURIComponent(order.id)}?key=${encodeURIComponent(order.accessKey)}`
    return [`Order ${order.id} confirmed`, mailLayout('Thank you, your order is in.',
      html`<p>Order <b>${order.id}</b> · ${formatCents(order.totalCents)}</p><p>Your order went to ${order.makers} ${order.makers === 1 ? 'maker' : 'makers'}. Each ships separately with its own tracking.</p><p><a href="${link}">View your order</a></p>`)]
  },
  /** orders.ts, notifyPaid (each seller) */
  newOrder: (vendorOrderId: string, items: { title: string; quantity: number }[], payoutCents: number): Mail => [`New order ${vendorOrderId}`, mailLayout('You have a new order',
    html`<p>${safeHtml(joinHtml(items.map((i) => html`${i.title} × ${i.quantity}`), '<br>'))}</p><p>You earn ${formatCents(payoutCents)}. <a href="${env.webUrl}/studio/orders">Open My Shop Dashboard</a></p>`)],
  /** orders.ts, POST /api/messages */
  buyerQuestion: (text: string): Mail => ['New question from a buyer', mailLayout('A buyer sent you a message',
    html`<p>${text.slice(0, 400)}</p><p><a href="${env.webUrl}/studio/messages">Reply in My Shop Dashboard</a></p>`)],
  /** orders.ts, POST /api/messages/threads/:id */
  threadReply: (fromSeller: boolean, shopName: string, text: string): Mail => [fromSeller ? `${shopName} replied` : 'New buyer message',
    mailLayout(fromSeller ? `${shopName} replied` : 'A buyer replied', html`<p>${text.slice(0, 400)}</p>`)],
  /** seller.ts, POST /api/seller/applications */
  sellerWelcome: (shopName: string): Mail => ['Your VoxBazaar shop is being set up', mailLayout('Welcome, maker!',
    html`<p>${shopName} is under review. Meanwhile, verify your identity, connect payouts and add products in <a href="${env.webUrl}/studio">My Shop Dashboard</a>.</p>`)],
  /** seller.ts, PATCH /api/seller/orders/:id (cancelled) */
  orderCancelled: (shopName: string, vendorOrderId: string, amountCents: number): Mail => ['Part of your order was cancelled', mailLayout('Order cancelled',
    html`<p>${shopName} cancelled order ${vendorOrderId}. We refunded ${formatCents(amountCents)} to your original payment method.</p>`)],
  /** seller.ts, PATCH /api/seller/orders/:id (shipped) */
  shipped: (shopName: string, carrier: string, tracking: string): Mail => [`Your order from ${shopName} has shipped`, mailLayout('On its way!',
    html`<p>${carrier} tracking: <b>${tracking}</b></p>`)],
  /** seller.ts, PATCH /api/seller/orders/:id (ready_for_pickup) */
  readyForPickup: (shopName: string): Mail => [`Ready for pickup at ${shopName}`, mailLayout('Ready for pickup',
    html`<p>${shopName} will message you a pickup time and place.</p>`)],
}
