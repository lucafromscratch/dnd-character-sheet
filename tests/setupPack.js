import { privatePath, readJson } from '../scripts/pack-files.mjs'
import { base, legacyIds } from '../src/lib/data/bundledCatalog.js'
import { initializeDataRegistry } from '../src/lib/data/dataRegistry.js'
import { trustedAliases } from '../src/lib/data/trustedAliases.js'

const packages = [readJson(privatePath)]
initializeDataRegistry({ base, packages, legacyIds: await trustedAliases(legacyIds, packages) })
