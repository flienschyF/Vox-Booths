'use client'
import { useCallback, useSyncExternalStore } from 'react'

// Light / dark theme. The page follows the device setting until the visitor picks a theme with the header
// button; that choice is kept in localStorage. <html data-theme="light|dark"> is the single switch: it sets
// color-scheme, so every light-dark() colour in the stylesheets (app/globals.css) picks the matching value.

import { THEME_KEY, type Theme } from './themeScript'
export { THEME_KEY, type Theme }
const THEME_COLOR: Record<Theme, string> = { light: '#FFFFFF', dark: '#131417' }

const stored = (): Theme | null => { try { const s = localStorage.getItem(THEME_KEY); return s === 'light' || s === 'dark' ? s : null } catch { return null } }
const systemTheme = (): Theme => (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')

function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[theme])
  listeners.forEach((l) => l())
}

const listeners = new Set<() => void>()
function subscribe(cb: () => void) {
  listeners.add(cb)
  const mq = matchMedia('(prefers-color-scheme: dark)')
  const onSystem = () => { if (!stored()) apply(systemTheme()) }
  const onStorage = (e: StorageEvent) => { if (e.key === THEME_KEY) apply(stored() ?? systemTheme()) } // other tabs
  mq.addEventListener('change', onSystem); window.addEventListener('storage', onStorage)
  return () => { listeners.delete(cb); mq.removeEventListener('change', onSystem); window.removeEventListener('storage', onStorage) }
}
const snapshot = (): Theme => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, snapshot, () => 'light' as Theme)
  const setTheme = useCallback((t: Theme) => { try { localStorage.setItem(THEME_KEY, t) } catch { /* private mode: this page only */ } apply(t) }, [])
  const toggle = useCallback(() => setTheme(snapshot() === 'dark' ? 'light' : 'dark'), [setTheme])
  return { theme, setTheme, toggle }
}
