import { vi } from 'vitest'
import { base, legacyIds } from '../../src/lib/data/bundledCatalog.js'

// Simulate a reload with new JS modules and the same browser database.
export async function boot() {
  vi.resetModules()
  const { initializePackageManager } = await import('../../src/lib/data/packageManager.js')
  const { getDataRegistry } = await import('../../src/lib/data/dataRegistry.js')
  const manager = await initializePackageManager({ base, legacyIds })
  return { manager, registry: getDataRegistry() }
}
