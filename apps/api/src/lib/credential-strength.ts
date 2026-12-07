// Pure checks: no environment reads, files or connections.
// Rejects published placeholders and obvious low-entropy patterns. This does not measure entropy, so deployed
// secrets must still come from a random generator (for example: bun -e "console.log(crypto.randomUUID()+crypto.randomUUID())").
const PLACEHOLDER_WORDS = /devonly|changeme|replaceme|placeholder|example|password|postgres|secret|default|development|voxbazaar|voxbooths|synthetic|letmein/
const SEQUENCES = ['abcdefghijklmnopqrstuvwxyz', 'abcdefghijklmnopqrstuvwxyz0123456789', '0123456789', '0123456789abcdef', 'qwertyuiopasdfghjklzxcvbnm']

export function isObviousWeakSecret(value: string): boolean {
  const compact = value.toLowerCase().replace(/[^a-z0-9]/g, '')
  if (!compact || PLACEHOLDER_WORDS.test(compact)) return true
  if (/\s/.test(value) || new Set(value).size < 8) return true
  // A short unit repeated to fill the value, such as "abab..." or "x7x7...".
  for (let width = 1; width <= Math.min(16, Math.floor(value.length / 2)); width++) {
    if (value === value.slice(0, width).repeat(Math.ceil(value.length / width)).slice(0, value.length)) return true
  }
  // Runs of the alphabet, digits, hex digits or keyboard rows, forwards or backwards.
  for (const alphabet of SEQUENCES) {
    const repeated = alphabet.repeat(Math.ceil(compact.length / alphabet.length) + 2)
    if (repeated.includes(compact) || [...repeated].reverse().join('').includes(compact)) return true
  }
  return false
}
