import { base, legacyIds } from '../src/lib/data/bundledCatalog.js'
import { initializeDataRegistry } from '../src/lib/data/dataRegistry.js'

initializeDataRegistry({ base, legacyIds })
