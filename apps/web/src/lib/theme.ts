// Theme choice (Light / Dark / System). Pure helpers, shared by the inline <head> script and the React hook.
// The choice is stored in localStorage; "system" (the default) follows prefers-color-scheme.

export type ThemeChoice = 'light' | 'dark' | 'system'
export type Theme = 'light' | 'dark'

export const THEME_KEY = 'voxbazaar-theme'
export const THEME_CHOICES: { value: ThemeChoice; label: string }[] = [
  { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }, { value: 'system', label: 'System' },
]
/** Browser theme-color per resolved theme (address bar on phones). */
export const THEME_COLORS: Record<Theme, string> = { light: '#FFFFFF', dark: '#111A29' }

/** Anything that is not a known choice (missing, corrupted, old value) means "system". */
export function parseThemeChoice(value: unknown): ThemeChoice {
  return value === 'light' || value === 'dark' || value === 'system' ? value : 'system'
}

export function resolveTheme(choice: ThemeChoice, systemPrefersDark: boolean): Theme {
  return choice === 'system' ? (systemPrefersDark ? 'dark' : 'light') : choice
}

/** Stored value for a choice: "system" is stored as no value, so the default stays the default. */
export function storedValue(choice: ThemeChoice): string | null {
  return choice === 'system' ? null : choice
}

/**
 * The script inlined in <head>. It runs before first paint and sets the `dark` class on <html>, so a page never
 * flashes the wrong theme. It must stay tiny, dependency-free and never throw (private mode can block localStorage).
 */
export const themeInitScript = `(function(){try{var c=null;try{c=localStorage.getItem(${JSON.stringify(THEME_KEY)})}catch(e){}
var d=c==='dark'||(c!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);
var r=document.documentElement;r.classList.toggle('dark',d);r.style.colorScheme=d?'dark':'light'}catch(e){}})()`
