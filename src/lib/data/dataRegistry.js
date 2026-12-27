import { buildSourceIndex } from './sourceIndex.js'
import { composeCatalog } from './composeCatalog.js'
import { catalogSchema } from './packageSchema.js'

// Publish all records and build indexes once before importing consumers.
// With only the SRD active, the Home can defer non-indexed spell descriptions.
let active

// Use the same completeness checks before persisting a change and on startup.
export function appCatalog(base, packages, collectSource) {
  const catalog = composeCatalog(base, packages, collectSource)
  catalog.maneuvers ??= []
  for (const key of Object.keys(catalogSchema.shape)) {
    if (!catalog[key]) throw new Error('Missing catalog section: ' + key)
  }
  for (const group of ['weapons', 'armor', 'tools', 'gear', 'weaponProperties']) {
    if (!catalog.equipment[group]) throw new Error('Missing equipment collection: ' + group)
  }
  return catalog
}

export function initializeDataRegistry({ base = {}, packages = [], legacyIds = {} }) {
  if (active) throw new Error('Data registry already initialized. Reload to change packages.')
  const sources = []
  const catalog = appCatalog(base, packages, source => sources.push(source))
  const indexes = new Map()
  for (const [key, rows] of Object.entries({ ...catalog, ...catalog.equipment })) {
    if (Array.isArray(rows)) indexes.set(key, new Map(rows.map(row => [row.id, row])))
  }
  active = {
    catalog,
    // Only the application supplies trusted migration aliases.
    legacyIds,
    get: (collection, id) => indexes.get(collection)?.get(id) ?? null,
    ...buildSourceIndex(sources, indexes),
  }
  return active
}

export function getDataRegistry() {
  if (!active) throw new Error('Initialize the data registry before importing game modules.')
  return active
}
