import { derived, writable } from 'svelte/store'
import { LOCALE_STORAGE_KEY, loadSavedLocale } from './locale.js'

// Keep the UI dictionaries independent of the catalog, so the selected one
// can load in parallel with the registry. Game data keeps its source language.
const loaders = {
  it: () => import('./it.json'),
  en: () => import('./en.json'),
}
export const availableLocales = Object.keys(loaders)
const initial = loadSavedLocale()
const messages = writable({ language: initial, dictionary: (await loaders[initial]()).default })
export const locale = derived(messages, value => value.language)
export const t = derived(messages, ({ dictionary }) => key =>
  key.split('.').reduce((value, part) => value?.[part], dictionary) ?? key)

let request = 0
export async function setLocale(language) {
  if (!availableLocales.includes(language)) throw new Error(`Lingua non supportata: ${language}`)
  const current = ++request
  const { default: dictionary } = await loaders[language]()
  if (current !== request) return
  messages.set({ language, dictionary })
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, language)
  } catch {
    /* La lingua resta valida per la sessione. */
  }
}
