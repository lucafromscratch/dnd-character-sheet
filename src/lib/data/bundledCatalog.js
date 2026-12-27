import { base as index } from './bundledCatalogIndex.js'
import descriptions from 'virtual:srd-spells-descriptions'

export { legacyIds } from './bundledCatalogIndex.js'
export const base = {
  ...index,
  spells: index.spells.map((spell, i) => ({ ...spell, description: descriptions[i] })),
}
