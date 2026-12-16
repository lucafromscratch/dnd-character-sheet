import { catalogSchema, packageSchema } from './packageSchema.js'
import { checkReferences } from './checkReferences.js'

// Se il pacchetto copre tutta la collezione, il suo ordine è quello canonico
// (il wizard usa la prima opzione). Un'aggiunta parziale conserva le posizioni
// esistenti, sostituisce i record interi e accoda gli ID nuovi.
function overlay(current = [], incoming) {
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
 * Base e pacchetti sono valori JSON. L'ultimo pacchetto ha precedenza.
 * Restituisce dati indipendenti dalle sorgenti, senza metadati o alias legacy.
 */
export function composeCatalog(base, packages) {
  const catalog = parse(catalogSchema, base, 'base')
  const seen = new Set()
  for (const [index, input] of packages.entries()) {
    const { manifest, data } = parse(packageSchema, input, 'packages[' + index + ']')
    if (seen.has(manifest.id)) throw new Error('Pacchetto duplicato: ' + manifest.id)
    seen.add(manifest.id)

    for (const [key, value] of Object.entries(data)) {
      if (key === 'equipment') {
        catalog.equipment ??= {}
        for (const [group, rows] of Object.entries(value)) {
          catalog.equipment[group] = overlay(catalog.equipment[group], rows)
        }
      } else if (key === 'rules' || key === 'referenceSections') {
        catalog[key] = value
      } else {
        catalog[key] = overlay(catalog[key], value)
      }
    }
  }
  checkReferences(catalog)
  return structuredClone(catalog)
}
