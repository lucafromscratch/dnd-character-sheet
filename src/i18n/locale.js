// Available before the catalog and the translation dictionaries have loaded.
export const LOCALE_STORAGE_KEY = 'dnd-character-sheet.locale.v1'

export function loadSavedLocale() {
  try {
    return localStorage.getItem(LOCALE_STORAGE_KEY) === 'en' ? 'en' : 'it'
  } catch {
    return 'it'
  }
}
