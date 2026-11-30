// Decides what an error card says. Kept free of React so unit tests can check the wording directly.
// The staff-session wording is shared by ErrorState, FormAlert and the Users page (adminUserChange.js),
// so there is one version of the "admin session ended" message.

export const STAFF_REAUTH_CODE = 'STAFF_REAUTH'
export const STAFF_REAUTH_TITLE = 'Your admin session has ended'
export const STAFF_REAUTH_MESSAGE = 'Sign in again with your Authenticator code to continue.'
export const SIGN_IN_AGAIN = 'Sign in again'
export const FORBIDDEN_TITLE = 'You don’t have access to this page'

type ApiLikeError = { status?: number; code?: string; message?: string } | null | undefined

/** The Marketplace Admin staff session (30-minute idle limit) has ended; ordinary sign-in may still be valid. */
export const isStaffReauth = (error: ApiLikeError) => error?.status === 401 && error?.code === STAFF_REAUTH_CODE

/** The existing sign-in page; it asks for the Authenticator code for staff accounts, then returns to `current`. */
export const staffSignInPath = (current?: string | null) => '/login?next=' + encodeURIComponent(current || '/admin')

export type ErrorView =
  | { kind: 'staff-reauth'; title: string; message: string; action: 'sign-in' }
  | { kind: 'forbidden'; title: string; message: string; action: null }
  | { kind: 'offline'; title: string; message: string; action: 'retry' }
  | { kind: 'not-found'; title: string; message: string; action: 'browse' }
  | { kind: 'generic'; title: string; message: string; action: 'retry' }

export function describeError(error: ApiLikeError, title?: string): ErrorView {
  const message = error?.message || 'Please try again in a moment.'
  if (isStaffReauth(error)) return { kind: 'staff-reauth', title: STAFF_REAUTH_TITLE, message: STAFF_REAUTH_MESSAGE, action: 'sign-in' }
  if (error?.status === 403) return { kind: 'forbidden', title: FORBIDDEN_TITLE, message, action: null }
  if (error?.code === 'NETWORK_ERROR') return { kind: 'offline', title: title || 'You appear to be offline', message, action: 'retry' }
  if (error?.status === 404) return { kind: 'not-found', title: title || 'We couldn’t find that', message, action: 'browse' }
  return { kind: 'generic', title: title || 'Something went wrong', message, action: 'retry' }
}
