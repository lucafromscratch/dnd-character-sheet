// Bare IDs keep the v2 rules engine and existing saves compatible. The manual
// and pickers also have a source-qualified address for every edition, even if
// a later import changes which record the old bare ID would resolve to.
export const bundledSource = { id: '#srd', name: 'SRD 5.2.1', label: 'SRD' }
export const phbId = 'phb-2024-it'
export const customSource = { id: '#homebrew', name: 'Homebrew', label: 'HOMEBREW' }
export const baseId = id => id?.split('@')[0]
const sourceLabel = id => id.replace(/-it$/, '').toUpperCase()

// Keep the source visible on a transferred sheet even before the corresponding
// book is installed. This label does not make an unavailable rule clickable.
export function savedSources(record) {
  const id = record?.packageId
  if (!id) return []
  if (id === bundledSource.id) return [bundledSource]
  return [{ id, name: record.packageName || id, label: sourceLabel(id) }]
}

function fingerprint(value) {
  return JSON.stringify(value, (_, v) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return v
    return Object.fromEntries(Object.keys(v).sort().map(key => [key, v[key]]))
  })
}

export function buildSourceIndex(sources, indexes) {
  const versions = new Map()
  const labels = new Map()
  const aliases = new Map()
  const providers = new Map()
  const books = []
  const key = (group, id) => group + '/' + id
  for (const { manifest, data } of sources) {
    const source = manifest ? {
      id: manifest.id, name: manifest.name, supplement: manifest.supplement,
      label: manifest.shortName || sourceLabel(manifest.id),
    } : bundledSource
    books.push(source)
    for (const [group, rows] of Object.entries({ ...data, ...data.equipment })) {
      if (!Array.isArray(rows)) continue
      for (const row of rows) {
        const address = key(group, row.id)
        if (!versions.has(address)) versions.set(address, [])
        versions.get(address).push({ source, row })
      }
    }
  }

  const variants = new Map()
  for (const [group, index] of indexes) {
    const list = []
    const originals = [...index.values()]
    for (const current of originals) {
      const rows = versions.get(key(group, current.id))
      const canonical = rows.findLast(v => !v.source.supplement) ?? rows[0]
      const distinct = new Map()
      for (const version of rows) {
        const hash = rows.length > 1 ? fingerprint(version.row) : ''
        if (!distinct.has(hash)) distinct.set(hash, [])
        distinct.get(hash).push(version)
      }
      const sets = [...distinct.values()].sort((a, b) => Number(b.includes(canonical)) - Number(a.includes(canonical)))
      for (const set of sets) {
        const primary = set.includes(canonical)
        const { source, row } = primary ? canonical : set.at(-1)
        const id = primary ? current.id : row.id + '@' + source.id
        const item = primary ? current : { ...row, id }
        list.push(item)
        labels.set(key(group, id), set.map(v => v.source))
        for (const v of set) {
          const qualified = row.id + '@' + v.source.id
          index.set(qualified, { ...v.row, id: qualified })
          aliases.set(key(group, qualified), id)
          if (v.source !== bundledSource) {
            const provider = { packageId: v.source.id, packageName: v.source.name }
            providers.set(key(group, qualified), provider)
            if (v.source === source) providers.set(key(group, id), provider)
          }
        }
      }
    }
    variants.set(group, list)
  }
  const visibleId = (group, id) => aliases.get(key(group, id)) ?? id
  const origins = (group, id) => labels.get(key(group, visibleId(group, id))) ?? []
  function pinnedId(group, id, selected) {
    const options = origins(group, id)
    const preferred = selected || providers.get(key(group, id))?.packageId || bundledSource.id
    const source = options.find(s => s.id === preferred) ?? options.at(-1)
    return source ? baseId(id) + '@' + source.id : id
  }
  // A chapter may refer to another record from the same book, for example
  // a subclass feature. Only fall back to the general catalog for external links.
  function relatedId(group, id, target, ref) {
    if (!ref) return ref
    const source = pinnedId(group, id).split('@')[1]
    return aliases.get(key(target, ref + '@' + source)) ?? ref
  }
  return {
    books, origins, visibleId, pinnedId, relatedId,
    variants: group => variants.get(group) ?? [],
    provider: (group, id) => providers.get(key(group, id)) ?? null,
  }
}
