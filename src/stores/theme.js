import { writable } from 'svelte/store'

// In-memory only (no localStorage): the app starts from the system preference
// (light/dark) and the choice lasts until reload, like the rest of the app
// (persistence is by JSON export/import only).
const prefersDark = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches

export const theme = writable(prefersDark() ? 'dark' : 'light')

export const THEMES = ['light', 'dark']

theme.subscribe(($theme) => {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.setAttribute('data-theme', $theme)
  // The browser UI colour (address bar) follows the theme actually chosen in the app.
  const bg = getComputedStyle(root).getPropertyValue('--bg').trim()
  if (bg) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg)
})
