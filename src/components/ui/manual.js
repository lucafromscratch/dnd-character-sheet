import { writable, get } from 'svelte/store'
import { SPELLS } from '../../lib/dataAccess.js'
import { customLibrary } from '../../stores/customLibrary.js'
import { referenceKey } from '../../lib/catalogChoices.js'
import { buildReferenceEntries, customReferenceEntries } from '../../lib/reference.js'

export const manual = writable(null)

export function openManual(reference, anchor) {
  anchor?.focus({ preventScroll: true })
  manual.set(reference)
}

// Una sola indicizzazione per lingua. I pacchetti vengono ricaricati all'avvio.
let cached
export function manualCatalog(translate, library = get(customLibrary)) {
  if (cached?.translate !== translate || cached.library !== library) {
    const books = cached?.translate === translate ? cached.books : buildReferenceEntries(SPELLS, translate)
    const entries = [...books, ...customReferenceEntries(library, translate)]
    cached = { translate, library, books, entries, index: new Map(entries.map(entry => [entry.id, entry])) }
  }
  return cached
}

// Una variante trovata nell'indice apre la regola madre, con la scelta in evidenza.
export function manualPage(index, reference) {
  const target = typeof reference === 'string' ? { key: referenceKey(...reference.split(':')) } : reference
  const key = target.key ?? referenceKey(target.type, target.id)
  const entry = target.article ?? index.get(key)
  if (!entry) return null
  return {
    key: entry.parent ?? key,
    ...(target.article && { article: target.article }),
    anchor: target.anchor ?? (entry.parent ? entry.traitId : ''),
    feature: target.feature ?? '',
    choices: entry.parent ? { [entry.traitId]: entry.optionId } : { ...target.choices },
  }
}

export function featureReference(feature) {
  const [type, id] = feature.source.split(':')
  return { type, id, anchor: 'level-' + feature.level, feature: feature.id }
}

export function ruleSummary(text = '', limit = 170) {
  const description = text.trim()
  if (description.length <= limit) return description
  const excerpt = description.slice(0, limit)
  const end = excerpt.lastIndexOf('. ')
  return end > 52 ? excerpt.slice(0, end + 1) : excerpt.replace(/\s+\S*$/, '') + '…'
}
