import { writable } from 'svelte/store'
import { CharacterConflict } from '../lib/characterArchive.js'
import { MapConflict } from '../lib/mapLibrary.js'
import { fromSheet } from '../lib/creatures.js'
import { prepareLink, rememberLink, forgetLink, syncLinkedSheet } from '../lib/tableSheet.js'
import { normalizeCharacter, requireArchive } from './archive.js'
import { canSyncCharacter, flushCharacterSave, publishTableChange } from './character.js'

export async function linkProfile(owner, row, t) {
  requireArchive()
  await flushCharacterSave()
  const c = normalizeCharacter(row.sheet)
  if (!canSyncCharacter(c.meta.id, row.revision)) throw new CharacterConflict()
  const sources = {}
  const profile = fromSheet(c, t, sources)
  const link = prepareLink(owner, row, c, profile, sources)
  await rememberLink(link)
  return { ...profile, binding: link.binding }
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
  function sync(owner, p, retry = false) {
    const binding = p?.binding
    if (!binding) return
    const signature = JSON.stringify([owner, p.hp, p.maxHp, p.temp, p.deathSaves, p.counters, p.focus, p.load, p.grip, p.worn,
      p.exhaustion, p.ordeal, p.drained, p.attacks.map(a => [a.stock, a.remaining])])
    // Capture the revision together with the participant, before entering the queue.
    // A movement can supersede an in-flight write without changing the balances.
    const revision = getEncounterRevision()
    const previous = seen.get(binding)
    if (!retry && previous?.signature === signature && (previous.synced || previous.revision === revision)) return
    const job = { signature, revision, synced: false }
    seen.set(binding, job)
    status(binding, { state: 'syncing' })
    queue = queue.then(async () => {
      try {
        requireArchive()
        const result = await syncLinkedSheet(owner, p, canSyncCharacter, revision)
        if (result?.row) publishTableChange(result)
        job.synced = true
        if (seen.get(binding) === job) status(binding, result && { state: 'synced', name: result.name })
      } catch (error) {
        if (seen.get(binding) !== job) return
        const state = error instanceof MapConflict ? 'syncOutdated' : error instanceof CharacterConflict ? 'syncConflict' : 'syncFailed'
        status(binding, { state })
      }
    })
  }
  function disconnect(binding) {
    queue = queue.then(async () => {
      try {
        await forgetLink(binding)
        status(binding, null)
      } catch { status(binding, { state: 'syncFailed' }) }
    })
  }
  return { subscribe: store.subscribe, sync, disconnect, settled: () => queue }
}
