import { writable } from 'svelte/store'
import { CharacterConflict } from '../lib/characterArchive.js'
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
export function createSheetSync() {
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
    if (!retry && seen.get(binding) === signature) return
    seen.set(binding, signature)
    status(binding, { state: 'syncing' })
    queue = queue.then(async () => {
      try {
        requireArchive()
        const result = await syncLinkedSheet(owner, p, canSyncCharacter)
        if (result?.row) publishTableChange(result)
        if (seen.get(binding) === signature) status(binding, result && { state: 'synced', name: result.name })
      } catch (error) {
        status(binding, { state: error instanceof CharacterConflict ? 'syncConflict' : 'syncFailed' })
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
