import './styles/themes.css'
import './styles/components.css'
import { enableOffline } from './stores/offline.js'
import { mount } from 'svelte'
import { initializePackageManager } from './lib/data/packageManager.js'
import { loadCustomLibrary } from './stores/customLibrary.js'

const [packageManager] = await Promise.all([initializePackageManager(), loadCustomLibrary()])

// All transitive data consumers must see the same catalog on first import.
const [{ default: App }, { locale }] = await Promise.all([
  import('./App.svelte'),
  import('./i18n/index.js'),
])
if (import.meta.env.DEV) {
  const { validateGameData } = await import('./lib/validateData.js')
  validateGameData().forEach(error => console.warn('Dati:', error))
}

// Keep <html lang> in sync with the selected language so screen readers,
// hyphenation and font fallbacks behave correctly in both languages.
locale.subscribe(value => {
  if (typeof document !== 'undefined') document.documentElement.lang = value
})

const app = mount(App, {
  target: document.getElementById('app'),
  props: { packageManager },
})

// Let the first screen load before downloading the remaining offline assets.
if (import.meta.env.PROD) {
  if (document.readyState === 'complete') enableOffline()
  else window.addEventListener('load', enableOffline, { once: true })
}

export default app
