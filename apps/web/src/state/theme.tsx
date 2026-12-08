'use client'
// Theme state. The <html> class is set before paint by the inline script (src/lib/theme.ts); this provider only
// reads localStorage after mount (never during render), keeps the class in sync and follows system changes.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { THEME_COLORS, THEME_KEY, parseThemeChoice, resolveTheme, storedValue, type Theme, type ThemeChoice } from '../lib/theme'

interface ThemeValue { ready: boolean; choice: ThemeChoice; theme: Theme; setChoice: (c: ThemeChoice) => void }
const ThemeContext = createContext<ThemeValue | null>(null)

function apply(theme: Theme) {
  const root = document.documentElement
  root.classList.toggle('dark', theme === 'dark')
  root.style.colorScheme = theme
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', THEME_COLORS[theme]))
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [choice, setChoiceState] = useState<ThemeChoice>('system')
  const [theme, setTheme] = useState<Theme>('light')
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let stored: string | null = null
    try { stored = localStorage.getItem(THEME_KEY) } catch {}
    setChoiceState(parseThemeChoice(stored)); setReady(true)
  }, [])

  useEffect(() => {
    if (!ready) return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const update = () => { const t = resolveTheme(choice, media.matches); setTheme(t); apply(t) }
    update()
    if (choice !== 'system') return
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [choice, ready])

  // Another tab changed the choice.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === THEME_KEY) setChoiceState(parseThemeChoice(e.newValue)) }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const setChoice = useCallback((c: ThemeChoice) => {
    setChoiceState(c)
    try { const v = storedValue(c); if (v) localStorage.setItem(THEME_KEY, v); else localStorage.removeItem(THEME_KEY) } catch {}
  }, [])

  return <ThemeContext.Provider value={{ ready, choice, theme, setChoice }}>{children}</ThemeContext.Provider>
}

export const useTheme = () => {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('ThemeProvider is missing')
  return ctx
}
