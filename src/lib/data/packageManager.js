import { trustedAliases } from './trustedAliases.js'
import { appCatalog, initializeDataRegistry } from './dataRegistry.js'
import { bundledSource } from './sourceIndex.js'
import { readPackages, savePackages } from './packageStorage.js'

// Keep both imports dynamic so the catalog never imports the awaiting entry point.
const loadSrd = () => import('./bundledCatalog.js')

// A page uses one snapshot for both the registry and preferences. Changes are
// validated against the entire proposed catalog, then committed only on confirmation.
export async function initializePackageManager({ deferSpellText = false } = {}) {
  let snapshot
  let problem
  let details
  try {
    snapshot = await readPackages()
  } catch {
    problem = 'storageUnavailable'
  }

  const packages = snapshot?.packages ?? []
  const disabled = new Set(Array.isArray(snapshot?.disabled) ? snapshot.disabled : [])
  const enabled = (list, off) => list.filter(pack => !off.has(pack?.manifest?.id))
  const active = enabled(packages, disabled)
  const useSrd = !active.length || !disabled.has(bundledSource.id)
  // Source comparison includes the text, so any active package needs the
  // complete SRD before registration. Only the single-source case can defer it.
  const deferred = deferSpellText && !active.length
  let srd
  if (useSrd) srd = deferred ? await import('./bundledCatalogIndex.js') : await loadSrd()
  let registry
  // Old saves still need the ID map when the included manual is disabled.
  const legacyIds = srd?.legacyIds ?? (await import('../../data/legacyIds.json')).default

  if (active.length) {
    try {
      initializeDataRegistry({
        base: srd?.base,
        legacyIds: await trustedAliases(legacyIds, active), packages: active,
      })
    } catch (error) {
      // Keep the original files available for repair after a schema/base change.
      problem = 'inactive'
      details = error.message
    }
  }
  if (!active.length || problem) {
    disabled.delete(bundledSource.id)
    srd ??= await loadSrd()
    registry = initializeDataRegistry({ base: srd.base, legacyIds })
  }
  const srdEnabled = !disabled.has(bundledSource.id)

  let ready = !deferred
  async function loadDetails() {
    if (ready) return
    const full = await loadSrd()
    if (ready) return
    srd = full
    // Preserve all identities and indexes, including the source-qualified
    // copies used by the manual and by characters with pinned rules.
    for (const group of full.detailedGroups) {
      for (const { id, description } of full.base[group]) {
        if (description === undefined) continue
        registry.get(group, id).description = description
        registry.get(group, id + '@' + bundledSource.id).description = description
      }
    }
    ready = true
  }

  function prepare(next, off = disabled) {
    if (!snapshot) throw new Error('Package storage unavailable')
    const remaining = enabled(next, off)
    // Removing the last active book restores the default, with a warning
    // in the confirmation dialog. There are no imported records to validate.
    const restoreSrd = !srdEnabled && !remaining.length
    if (!restoreSrd) appCatalog(off.has(bundledSource.id) ? {} : srd.base, remaining)
    const inactive = next.map(pack => pack?.manifest?.id).filter(id => off.has(id))
    if (!restoreSrd && off.has(bundledSource.id)) inactive.push(bundledSource.id)
    return { restoreSrd, save: () => savePackages(snapshot.revision, next, inactive) }
  }

  async function prepareSrdToggle() {
    const off = new Set(disabled)
    if (srdEnabled) off.add(bundledSource.id)
    else {
      srd ??= await loadSrd()
      off.delete(bundledSource.id)
    }
    return prepare(packages, off)
  }

  function prepareImport(input) {
    const index = packages.findIndex(pack => pack?.manifest?.id === input?.manifest?.id)
    const next = [...packages]
    next[index < 0 ? next.length : index] = input
    const off = new Set(disabled)
    off.delete(input?.manifest?.id)
    return { ...prepare(next, off), previous: index < 0 ? null : manifests[index] }
  }

  function prepareToggle(index) {
    const id = manifests[index]?.id
    if (!id) throw new Error('Unknown package')
    const off = new Set(disabled)
    if (off.has(id)) off.delete(id)
    else off.add(id)
    return prepare(packages, off)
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
  return {
    manifests, disabled, problem, details, srdEnabled, loadDetails, prepareSrdToggle,
    prepareToggle, prepareImport, prepareRemoval, prepareReset: () => prepare([]),
  }
}
