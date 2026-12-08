// Theme choice (Light / Dark / System): parsing the stored value, resolving it against the system setting, and the
// inline <head> script that applies it before first paint.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { THEME_CHOICES, THEME_KEY, parseThemeChoice, resolveTheme, storedValue, themeInitScript } from '../../src/lib/theme.ts'

test('choices are Light, Dark and System, in that order', () => {
  assert.deepEqual(THEME_CHOICES.map((c) => c.label), ['Light', 'Dark', 'System'])
})

test('an unknown, missing or corrupted stored value means "system"', () => {
  for (const v of [null, undefined, '', 'DARK', 'auto', '{"x":1}', 1, true]) assert.equal(parseThemeChoice(v), 'system', String(v))
  for (const v of ['light', 'dark', 'system']) assert.equal(parseThemeChoice(v), v)
})

test('System follows prefers-color-scheme; Light and Dark ignore it', () => {
  assert.equal(resolveTheme('system', true), 'dark')
  assert.equal(resolveTheme('system', false), 'light')
  for (const prefersDark of [true, false]) {
    assert.equal(resolveTheme('light', prefersDark), 'light')
    assert.equal(resolveTheme('dark', prefersDark), 'dark')
  }
})

test('"system" is stored as no value, so the default stays the default', () => {
  assert.equal(storedValue('system'), null)
  assert.equal(storedValue('dark'), 'dark')
  assert.equal(storedValue('light'), 'light')
})

/** Runs the inline script against a fake document, localStorage and matchMedia. */
function runInit({ stored, prefersDark, storageThrows = false }) {
  const classes = new Set(), style = {}
  const document = { documentElement: { style, classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) } } }
  const localStorage = { getItem: (k) => { if (storageThrows) throw new Error('blocked'); return k === THEME_KEY ? stored : null } }
  const window = { matchMedia: (q) => ({ matches: q === '(prefers-color-scheme: dark)' && prefersDark }) }
  new Function('document', 'localStorage', 'window', themeInitScript)(document, localStorage, window)
  return { dark: classes.has('dark'), scheme: style.colorScheme }
}

test('the head script sets the dark class before paint, from the stored choice or the system setting', () => {
  assert.deepEqual(runInit({ stored: 'dark', prefersDark: false }), { dark: true, scheme: 'dark' })
  assert.deepEqual(runInit({ stored: 'light', prefersDark: true }), { dark: false, scheme: 'light' })
  assert.deepEqual(runInit({ stored: null, prefersDark: true }), { dark: true, scheme: 'dark' })
  assert.deepEqual(runInit({ stored: null, prefersDark: false }), { dark: false, scheme: 'light' })
  assert.deepEqual(runInit({ stored: 'garbage', prefersDark: true }), { dark: true, scheme: 'dark' })
})

test('the head script never throws when storage is blocked (private mode): it falls back to the system setting', () => {
  assert.deepEqual(runInit({ stored: 'light', prefersDark: true, storageThrows: true }), { dark: true, scheme: 'dark' })
})

test('the root layout inlines the script and the theme hook never reads storage during render', () => {
  const layout = readFileSync(new URL('../../app/layout.tsx', import.meta.url), 'utf8')
  assert.match(layout, /dangerouslySetInnerHTML=\{\{ __html: themeInitScript \}\}/)
  assert.match(layout, /<html lang="en" suppressHydrationWarning>/)
  const hook = readFileSync(new URL('../../src/state/theme.tsx', import.meta.url), 'utf8')
  const render = hook.slice(hook.indexOf('export function ThemeProvider'), hook.indexOf('useEffect('))
  assert.doesNotMatch(render, /localStorage/, 'no localStorage before the first effect')
})
