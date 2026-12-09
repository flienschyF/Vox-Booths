'use client'
import { Moon, Sun } from 'lucide-react'
import { useTheme } from '../lib/theme'

/** Light / dark switch. The icon shows the theme you switch TO (moon in light, sun in dark). */
export function ThemeToggle({ className = '' }: { className?: string }) {
  const { theme, toggle } = useTheme()
  const dark = theme === 'dark'
  return <button type="button" onClick={toggle} aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'} title={dark ? 'Light theme' : 'Dark theme'}
    className={'btn-reset relative inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink hover:bg-cream hover:text-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vb-blue ' + className}>
    {/* Both icons are rendered so the server markup matches whichever theme the head script picked. */}
    <Moon size={20} className="theme-light" aria-hidden="true" /><Sun size={20} className="theme-dark" aria-hidden="true" />
  </button>
}
