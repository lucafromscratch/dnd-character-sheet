import { writable } from 'svelte/store'
import { SPELLS } from '../../lib/dataAccess.js'
import { buildReferenceEntries } from '../../lib/reference.js'

export const manualPreview = writable(null)

// Il catalogo cambia solo al ricaricamento dei pacchetti o al cambio della lingua.
let translator
let index
export function manualEntry(reference, translate) {
  if (!reference) return null
  if (translator !== translate) {
    translator = translate
    index = new Map(buildReferenceEntries(SPELLS, translate).map(entry => [entry.id, entry]))
  }
  return index.get(`${reference.type}:${reference.id}`)
}

export function previewText(entry) {
  const titles = entry.sections?.map(section => section.title).join(' · ')
  const text = entry.type === 'species' && titles ? titles : entry.description?.trim() || titles || ''
  if (text.length <= 280) return text
  const excerpt = text.slice(0, 280)
  const end = excerpt.lastIndexOf('. ')
  return end > 90 ? excerpt.slice(0, end + 1) : excerpt.replace(/\s+\S*$/, '') + '…'
}
