import { canonicalSpellId } from './spellIds.js'
import { composeCatalog } from './composeCatalog.js'
import { catalogSchema } from './packageSchema.js'

// Consumers build derived indexes when their modules are evaluated. Publish a
// single complete snapshot before importing any of those modules.
let active

export function initializeDataRegistry({ base = {}, packages = [], legacyIds = {} }) {
  if (active) throw new Error('Data registry already initialized. Reload to change packages.')
  const catalog = composeCatalog(base, packages)
  catalog.maneuvers ??= []
  for (const key of Object.keys(catalogSchema.shape)) {
    if (!catalog[key]) throw new Error('Missing catalog section: ' + key)
  }
  for (const group of ['weapons', 'armor', 'tools', 'gear', 'weaponProperties']) {
    if (!catalog.equipment[group]) throw new Error('Missing equipment collection: ' + group)
  }
  const indexes = new Map()
  for (const [key, rows] of Object.entries({ ...catalog, ...catalog.equipment })) {
    if (Array.isArray(rows)) indexes.set(key, new Map(rows.map(row => [row.id, row])))
  }
  // Match composeCatalog's last-record-wins order, including equipment subgroups.
  const providers = new Map()
  for (const { manifest, data } of packages) {
    const provider = { packageId: manifest.id, packageName: manifest.name }
    for (const [group, rows] of Object.entries({ ...data, ...data.equipment })) {
      if (!Array.isArray(rows)) continue
      for (const row of rows) {
        const id = group === 'spells' ? canonicalSpellId(row.id) : row.id
        providers.set(group + '/' + id, provider)
      }
    }
  }
  active = {
    catalog,
    // Only the application supplies trusted migration aliases.
    legacyIds,
    get: (collection, id) => indexes.get(collection)?.get(id) ?? null,
    provider: (collection, id) => providers.get(collection + '/' + id) ?? null,
  }
  return active
}

export function getDataRegistry() {
  if (!active) throw new Error('Initialize the data registry before importing game modules.')
  return active
}
