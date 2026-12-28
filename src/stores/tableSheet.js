import { writable } from 'svelte/store'
import { CharacterConflict, fullCharacter } from '../lib/characterArchive.js'
import { MapConflict } from '../lib/mapLibrary.js'
import { fromSheet } from '../lib/creatures.js'
import { prepareLink, rememberLink, forgetLink, syncLinkedSheet } from '../lib/tableSheet.js'
import { normalizeCharacter, requireArchive } from './archive.js'
import { canSyncCharacter, flushCharacterSave, publishTableChange } from './character.js'

export async function prepareProfile(owner, row, t) {
  requireArchive()
  await flushCharacterSave()
  const c = normalizeCharacter((await fullCharacter(row)).sheet)
  if (!canSyncCharacter(c.meta.id, row.revision)) throw new CharacterConflict()
  const sources = {}
  const profile = fromSheet(c, t, sources)
  const link = prepareLink(owner, row, c, profile, sources)
  return { profile: { ...profile, binding: link.binding }, link }
}

export async function linkProfile(owner, row, t) {
  const { profile, link } = await prepareProfile(owner, row, t)
  await rememberLink(link)
  return profile
}

// Process snapshots in arrival order, including a final update immediately
// before leaving the game. Movement alone never needs an archive write.
export function createSheetSync(getEncounterRevision = () => undefined) {
  const store = writable({})
  const seen = new Map()
  let queue = Promise.resolve()
  function status(binding, value) {
    store.update(s => ({ ...s, [binding]: value }))
  }
  function sync(owner, p, retry = false, sheetRevision) {
    const binding = p?.binding
    if (!binding) return
    const signature = JSON.stringify([owner, p.hp, p.maxHp, p.temp, p.deathSaves, p.counters, p.focus, p.load, p.grip, p.worn,
      p.exhaustion, p.ordeal, p.drained, p.attacks.map(a => [a.stock, a.remaining])])
    // Capture the revision together with the participant, before entering the queue.
    // A movement can supersede an in-flight write without changing the balances.
    const revision = getEncounterRevision()
    const previous = seen.get(binding)
    if (!retry && previous?.signature === signature && previous.sheetRevision === sheetRevision &&
        (previous.synced || previous.revision === revision)) return
    const job = { signature, revision, sheetRevision, synced: false }
    seen.set(binding, job)
    status(binding, { state: 'syncing' })
    queue = queue.then(async () => {
      try {
        requireArchive()
        const result = await syncLinkedSheet(owner, p, canSyncCharacter, revision)
        if (result?.row) {
          // Publishing our own write updates archiveRows. Do not enqueue a
          // second sync for that notification, only for an external revision.
          if (sheetRevision !== undefined) job.sheetRevision = result.row.revision
          publishTableChange(result)
        }
        job.synced = !!result
        if (seen.get(binding) === job) status(binding, result
          ? { state: 'synced', name: result.name } : { state: 'syncDetached' })
      } catch (error) {
        if (seen.get(binding) !== job) return
        const state = error instanceof MapConflict ? 'syncOutdated' : error instanceof CharacterConflict ? 'syncConflict' : 'syncFailed'
        status(binding, { state })
      }
    })
  }
  function disconnect(binding, owner) {
    queue = queue.then(async () => {
      try {
        await forgetLink(binding, owner)
        seen.delete(binding)
        status(binding, { state: 'syncDetached' })
      } catch { status(binding, { state: 'syncFailed' }) }
    })
  }
  return { subscribe: store.subscribe, sync, disconnect, settled: () => queue }
}
