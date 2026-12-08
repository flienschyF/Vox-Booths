// HTML for transactional emails. Every value interpolated into html`` is escaped unless it is wrapped in safeHtml(),
// which is only for fragments this code built itself with html`` or joinHtml(). User text (names, titles, messages,
// reasons, tracking numbers) must never reach an email any other way.

/** HTML produced by html`` or joinHtml(). A plain string at runtime; the type stops raw strings reaching mailLayout. */
export type SafeHtml = string & { readonly __safeHtml: true }

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
export const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (c) => ENTITIES[c]!)

const RAW = Symbol('safeHtml')
type Raw = { readonly [RAW]: string }
/** Marks a fragment built by this code as already safe, so html`` does not escape it again. */
export const safeHtml = (fragment: SafeHtml): Raw => ({ [RAW]: fragment })
const isRaw = (value: unknown): value is Raw => typeof value === 'object' && value !== null && RAW in value

export function html(strings: TemplateStringsArray, ...values: unknown[]): SafeHtml {
  let out = strings[0]!
  values.forEach((value, i) => { out += (isRaw(value) ? value[RAW] : escapeHtml(value)) + strings[i + 1] })
  return out as SafeHtml
}

/** Joins fragments built with html``. The separator is markup written in this code, never user text. */
export const joinHtml = (parts: SafeHtml[], separator: '' | '<br>' = '') => parts.join(separator) as SafeHtml

/** Subjects are plain text: control characters (CR, LF and others) become spaces, then 200 characters at most. */
export const mailSubject = (subject: string) => String(subject ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 200)

/**
 * The shared transactional email frame. The title is escaped here; the body must already be SafeHtml.
 * With webUrl (the site's origin) the VoxBooths logo is shown at the top, loaded from the website as a PNG
 * (/images/voxbooths-logo-email.png, 2x for sharp screens); mail clients that block images show the alt text.
 */
export const mailLayout = (title: string, body: SafeHtml, webUrl?: string) =>
  `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:auto;color:#142033">${webUrl ? `<img src="${escapeHtml(webUrl.replace(/\/$/, ''))}/images/voxbooths-logo-email.png" alt="VoxBooths by Voxlumedia" width="180" height="45" style="display:block;border:0;margin:0 0 8px">` : ''}<h2 style="font-family:Georgia,serif">${escapeHtml(title)}</h2>${body}<p style="color:#4E5F78;font-size:12px;margin-top:32px">VoxBooths · Your Business. Your Booth. Your Marketplace.</p></div>`
