// Le stesse soglie si applicano ai filtri, alle scelte singole e multiple.
export const INLINE_OPTIONS = 4
export const SEARCH_THRESHOLD = 12
export const CATALOG_THRESHOLD = 24

export function normalizeSearch(text) {
  return String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()
}

export function filterOptions(options, query) {
  const term = normalizeSearch(query)
  return term ? options.filter(option =>
    normalizeSearch([option.label, option.detail, option.hint].join(' ')).includes(term)
  ) : options
}

// Zero indica una selezione senza limite, come nelle competenze della scheda.
export function toggleValue(values, id, max) {
  if (values.includes(id)) return values.filter(other => other !== id)
  if (max && values.length >= max) return values
  return [...values, id]
}
