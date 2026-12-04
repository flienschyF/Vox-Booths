// Which Open Your Shop field belongs to which step.
//
// The split is presentation only: POST /api/seller/applications takes the whole application in one request and
// requires the account fields (fullName, email, password) alongside the shop fields when the visitor has no account
// yet. Step 1 therefore only gates; step 2 submits everything.
export const SELL_STEPS: readonly (readonly string[])[] = [
  ['shopName', 'fullName', 'email', 'password'],
  ['category', 'city', 'state'],
] as const

/** The fields of a 1-based step. */
export const sellStepFields = (step: number): string[] => [...(SELL_STEPS[step - 1] ?? [])]

/**
 * The earliest step holding one of these field errors, or null when no step owns any of them. Used to send the
 * seller back to the step that can actually show the message the API returned.
 */
export const firstStepWithError = (errors: Record<string, unknown>): number | null => {
  const named = Object.keys(errors ?? {})
  for (let i = 0; i < SELL_STEPS.length; i++) if (SELL_STEPS[i].some((f) => named.includes(f))) return i + 1
  return null
}
