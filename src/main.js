import './styles/themes.css'
import './styles/components.css'
import './stores/theme.js'
import { loadSavedLocale } from './i18n/locale.js'
import { enableOffline } from './stores/offline.js'
import { mount } from 'svelte'
import { initializePackageManager } from './lib/data/packageManager.js'
import { loadCustomLibrary } from './stores/customLibrary.js'

const target = document.getElementById('app')

try {
  const [packageManager, { locale }] = await Promise.all([
    initializePackageManager({ deferSpellText: true }), import('./i18n/messages.js'), loadCustomLibrary(),
  ])

  // All transitive data consumers must see the same catalog on first import.
  const { default: App } = await import('./App.svelte')
  if (import.meta.env.DEV) {
    const { validateGameData } = await import('./lib/validateData.js')
    validateGameData().forEach(error => console.warn('Dati:', error))
  }

  locale.subscribe(value => { document.documentElement.lang = value })
  mount(App, { target, props: { packageManager } })

  // Let the first screen load before downloading the remaining offline assets.
  if (import.meta.env.PROD) {
    if (document.readyState === 'complete') enableOffline()
    else window.addEventListener('load', enableOffline, { once: true })
  }
} catch (error) {
  // The catalog or App itself may be unavailable, including its translations.
  console.error('Application startup failed', error)
  const lang = loadSavedLocale()
  document.documentElement.lang = lang
  const message = document.createElement('p')
  message.setAttribute('role', 'alert')
  message.textContent = lang === 'en'
    ? 'Could not start the app. Check your connection and try again.'
    : 'Impossibile avviare l’app. Controlla la connessione e riprova.'
  const retry = document.createElement('button')
  retry.className = 'btn btn-accent'
  retry.textContent = lang === 'en' ? 'Retry' : 'Riprova'
  // A new document retries failed module downloads and rebuilds the registry.
  retry.addEventListener('click', () => window.location.reload())
  target.classList.add('startup-error')
  target.replaceChildren(message, retry)
}
