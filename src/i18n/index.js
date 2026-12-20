import { writable, derived, get } from 'svelte/store'
import en from './en.json'
import it from './it.json'
import { characterLabel } from '../lib/characterCatalog.js'
import * as data from '../lib/dataAccess.js'

// Interfaccia in italiano (predefinita) e inglese. I dati di gioco (classi, incantesimi, ecc.)
// sono invece solo in italiano: vengono dal catalogo SRD e dai pacchetti locali e non hanno un overlay per lingua.
const dictionaries = { it, en }
const LOCALE_STORAGE_KEY = 'dnd-character-sheet.locale.v1'

const loadSavedLocale = () => {
  try {
    const saved = localStorage.getItem(LOCALE_STORAGE_KEY)
    return saved && dictionaries[saved] ? saved : 'it'
  } catch {
    return 'it'
  }
}

export const locale = writable(loadSavedLocale())
locale.subscribe((value) => {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, value)
  } catch {
    /* storage non disponibile: la lingua resta valida per la sessione */
  }
})

export const availableLocales = Object.keys(dictionaries)
export const setLocale = async (value) => {
  if (!dictionaries[value]) throw new Error(`Lingua non supportata: ${value}`)
  locale.set(value)
}

const getPath = (obj, path) => path.split('.').reduce((acc, key) => (acc && acc[key] !== undefined ? acc[key] : undefined), obj)

/** Nel componente: `import { t } from '../i18n'; $t('nav.abilities')` */
export const t = derived(locale, ($locale) => (key) => {
  const value = getPath(dictionaries[$locale] || dictionaries.it, key)
  if (value !== undefined) return value
  const fallback = getPath(dictionaries.it, key)
  return fallback !== undefined ? fallback : key
})

/** Sostituisce i {segnaposto}: format($t('x.y'), { name: 'Aria' }). */
export const format = (str, vars = {}) => str.replace(/\{(\w+)\}/g, (_, key) => (vars[key] !== undefined ? vars[key] : `{${key}}`))

// ---------------------------------------------------------------- nomi e descrizioni dei dati di gioco
const collectionFor = category => {
  if (category === 'weaponMasteries') return 'weapons'
  if (category === 'fightingStyles') return 'feats'
  return category
}

export const gameDataText = (category, key, field = 'name') => {
  const record = data.getRecord(collectionFor(category), key)
  if (!record) return field === 'name' ? key : ''
  return record[field] ?? (field === 'description' ? record.text ?? '' : '')
}

export const gameDataTextById = (id, field = 'name', _locale, fallback = '') => {
  for (const category of [
    'features', 'subclassFeatures', 'traits', 'feats', 'abilities', 'skills', 'classes', 'species',
    'backgrounds', 'tools', 'conditions', 'subclasses', 'weapons', 'armor', 'masteryRules', 'maneuvers',
  ]) {
    const record = data.getRecord(category, id)
    if (record) return record[field] ?? (field === 'description' ? record.text ?? '' : '') ?? fallback
  }
  return fallback
}

const SOURCE_GROUPS = { class: 'classes', background: 'backgrounds', species: 'species', subclass: 'subclasses', feat: 'feats' }
export const gameDataSourceName = (source, _locale, character) => {
  if (!source) return ''
  const personal = character?.features?.find(f => f.customFeat && f.id === source)
  if (personal) return personal.name
  const separator = source.indexOf(':')
  if (separator > 0) {
    const category = SOURCE_GROUPS[source.slice(0, separator)]
    if (category) {
      const id = source.slice(separator + 1)
      if (character) return characterLabel(character, category === 'feats' ? 'feature' : category, id)
      return gameDataText(category, id, 'name')
    }
  }
  return source
}

export const abilityName = (id) => gameDataText('abilities', id)
export const skillName = (id) => gameDataText('skills', id)
export const className = (id) => gameDataText('classes', id)
export const speciesName = (id) => gameDataText('species', id)
export const backgroundName = (id) => gameDataText('backgrounds', id)
export const backgroundDescription = (id) => gameDataText('backgrounds', id, 'text')
export const featName = (id) => gameDataText('feats', id)
/** Gli strumenti con variante si salvano come `gaming_set:dice`. */
export const toolName = (id) => {
  const [base, variant] = String(id).split(':')
  const tool = data.getTool(base)
  if (!tool) return String(id)
  const v = variant && tool.variants?.find((x) => x.id === variant)
  return v ? `${tool.name} (${v.name})` : tool.name
}

/** Inverso di toolName: dal testo scritto dall'utente all'id dello strumento (o testo libero se non è noto). */
export const toolIdFromText = (text) => {
  const value = String(text).trim()
  if (!value) return ''
  if (data.getTool(value.split(':')[0])) return value
  const key = value.toLowerCase()
  for (const tool of data.TOOLS) {
    if (tool.name.toLowerCase() === key) return tool.id
    for (const v of tool.variants ?? []) if (`${tool.name} (${v.name})`.toLowerCase() === key) return `${tool.id}:${v.id}`
  }
  return value
}
