import { base as index } from './bundledCatalogIndex.js'
import descriptions from 'virtual:srd-descriptions'

export { legacyIds } from './bundledCatalogIndex.js'
export const base = { ...index }
export const detailedGroups = Object.keys(descriptions)
for (const group of detailedGroups) {
  base[group] = index[group].map((row, i) => {
    const description = descriptions[group][i]
    return description == null ? row : { ...row, description }
  })
}
