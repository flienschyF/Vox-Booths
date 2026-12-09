// Shared by the server layout (the <head> script) and the client theme hook (src/lib/theme.ts).
export type Theme = 'light' | 'dark'
export const THEME_KEY = 'voxbazaar-theme'

/** Runs in <head> before the first paint so a dark-theme visitor never sees a white flash. Keep it tiny and dependency-free. */
export const themeInitScript = `(function(){try{var s=localStorage.getItem('${THEME_KEY}');var t=s==='light'||s==='dark'?s:(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.dataset.theme=t}catch(e){}})()`

