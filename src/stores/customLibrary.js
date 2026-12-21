import { writable, get } from 'svelte/store'
import { customSchema, emptyCustom } from '../lib/customContent.js'
import { readCustom, saveCustom, PackageConflictError } from '../lib/data/packageStorage.js'

export const customLibrary = writable(emptyCustom())
export const customUnavailable = writable(false)
let revision

export async function loadCustomLibrary() {
  try {
    const snapshot = await readCustom()
    const library = snapshot.library ? customSchema.parse(snapshot.library) : emptyCustom()
    revision = snapshot.revision
    customLibrary.set(library)
    customUnavailable.set(false)
  } catch {
    customUnavailable.set(true)
  }
}

// A sheet import can commit this change together with the new character.
export function prepareLibrary(input) {
  const library = customSchema.parse(input)
  const expected = revision
  return {
    revision: expected, library,
    publish() {
      revision = expected + 1
      customLibrary.set(library)
    },
  }
}

export async function replaceLibrary(input) {
  const change = prepareLibrary(input)
  await saveCustom(change.revision, change.library)
  change.publish()
}

export function writeModel(group, model, remove = false) {
  const library = get(customLibrary)
  const rows = library.data[group]
  const index = rows.findIndex(row => row.id === model.id)
  const next = remove ? rows.filter(row => row.id !== model.id)
    : index < 0 ? [...rows, model] : rows.with(index, model)
  return replaceLibrary({ ...library, data: { ...library.data, [group]: next } })
}

export function libraryError(error, t) {
  if (error instanceof PackageConflictError) return t('dataPackages.conflict')
  if (error instanceof SyntaxError) return t('dataPackages.invalidJson')
  if (error?.name === 'QuotaExceededError') return t('dataPackages.quota')
  if (error.issues) return t('custom.invalid') + ' ' + error.issues.slice(0, 3).map(i => i.path.join('.')).join(', ')
  return t('dataPackages.saveFailed')
}
