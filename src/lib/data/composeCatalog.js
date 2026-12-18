import { catalogSchema, packageSchema } from './packageSchema.js'
import { checkReferences } from './checkReferences.js'

// Se il pacchetto copre tutta la collezione, il suo ordine è quello canonico
// (il wizard usa la prima opzione). Un'aggiunta parziale conserva le posizioni
// esistenti, sostituisce i record interi e accoda gli ID nuovi.
function overlay(current = [], incoming, supplement) {
  if (supplement) {
    const existing = new Set(current.map(row => row.id))
    return current.concat(incoming.filter(row => !existing.has(row.id)))
  }
  const updates = new Map(incoming.map(row => [row.id, row]))
  if (current.every(row => updates.has(row.id))) return incoming
  const result = current.map(row => {
    const replacement = updates.get(row.id)
    updates.delete(row.id)
    return replacement ?? row
  })
  return result.concat([...updates.values()])
}

function parse(schema, input, label) {
  const result = schema.safeParse(input)
  if (result.success) return result.data
  const details = result.error.issues.slice(0, 10)
    .map(issue => [label, ...issue.path].join('.') + ': ' + issue.message)
  throw new Error(details.join('\n'))
}

/**
 * La proiezione per le regole mantiene la precedenza dei pacchetti v2 ordinari.
 * Un supplemento aggiunge solo gli ID liberi. Il registro conserva tutte le fonti.
 * Restituisce dati indipendenti dalle sorgenti, senza metadati o alias legacy.
 */
export function composeCatalog(base, packages, collectSource) {
  const catalog = parse(catalogSchema, base, 'base')
  // The overlay below only assigns new arrays. Preserve the parsed records
  // separately so their origin and any other versions remain available.
  if (Object.keys(catalog).length) collectSource?.({ data: { ...catalog, equipment: { ...catalog.equipment } } })
  const seen = new Set()
  for (const [index, input] of packages.entries()) {
    const { manifest, data, compatibility } = parse(packageSchema, input, 'packages[' + index + ']')
    if (seen.has(manifest.id)) throw new Error('Pacchetto duplicato: ' + manifest.id)
    if (manifest.ruleset === '2014' && !manifest.supplement) {
      throw new Error('manifest.ruleset: il regolamento 2014 richiede supplement: true')
    }
    if (manifest.supplement && (data.rules || data.referenceSections || compatibility)) {
      throw new Error('Un supplemento può aggiungere solo collezioni')
    }
    seen.add(manifest.id)
    collectSource?.({ manifest, data })

    for (const [key, value] of Object.entries(data)) {
      if (key === 'equipment') {
        catalog.equipment ??= {}
        for (const [group, rows] of Object.entries(value)) {
          catalog.equipment[group] = overlay(catalog.equipment[group], rows, manifest.supplement)
        }
      } else if (key === 'rules' || key === 'referenceSections') {
        catalog[key] = value
      } else {
        catalog[key] = overlay(catalog[key], value, manifest.supplement)
      }
    }
  }
  checkReferences(catalog)
  return structuredClone(catalog)
}
