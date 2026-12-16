import { trustedAliases } from './trustedAliases.js'
import { composeCatalog } from './composeCatalog.js'
import { initializeDataRegistry } from './dataRegistry.js'
import { readPackages, savePackages } from './packageStorage.js'

// A page uses one snapshot for both the registry and preferences. Changes are
// validated against the entire proposed catalog, then committed only on confirmation.
export async function initializePackageManager({ base, legacyIds }) {
  let snapshot
  let problem
  let details
  try {
    snapshot = await readPackages()
  } catch {
    problem = 'storageUnavailable'
  }

  const packages = snapshot?.packages ?? []
  if (packages.length) {
    try {
      initializeDataRegistry({ base, legacyIds: await trustedAliases(legacyIds, packages), packages })
    } catch (error) {
      // Keep the original files available for repair after a schema/base change.
      problem = 'inactive'
      details = error.message
    }
  }
  if (!packages.length || problem) initializeDataRegistry({ base, legacyIds })

  function prepare(next) {
    if (!snapshot) throw new Error('Package storage unavailable')
    composeCatalog(base, next)
    return { save: () => savePackages(snapshot.revision, next) }
  }

  function prepareImport(input) {
    const index = packages.findIndex(pack => pack?.manifest?.id === input?.manifest?.id)
    const next = [...packages]
    next[index < 0 ? next.length : index] = input
    return { ...prepare(next), previous: index < 0 ? null : manifests[index] }
  }

  function prepareRemoval(index) {
    if (!Number.isInteger(index) || !Object.hasOwn(packages, index)) throw new Error('Unknown package')
    return prepare(packages.filter((_, i) => i !== index))
  }

  // Even an incompatible package must be identifiable and removable.
  const manifests = packages.map(pack => {
    const { id, name, version } = pack?.manifest ?? {}
    return {
      id: typeof id === 'string' ? id : '',
      name: typeof name === 'string' ? name : '',
      version: typeof version === 'string' ? version : '',
    }
  })
  return { manifests, problem, details, prepareImport, prepareRemoval, prepareReset: () => prepare([]) }
}
