import { writable } from 'svelte/store'
import { encounters, MapConflict } from './mapLibrary.js'
import { masterChange, playerChange, publicProfile } from './liveTable.js'
import type { EncounterRecord, EncounterState, Participant, TableCommand } from './models'

type Selection = string | undefined
type Snapshot = { state: EncounterState, selectedId: Selection }
type Profile = NonNullable<ReturnType<typeof publicProfile>>
interface SessionOptions {
  commit: (record: EncounterRecord) => void
  copyName: (name: string) => Promise<string | null>
  failed: (phase: 'save' | 'publish') => Promise<void>
  approve: (owner: Participant, profile: Profile) => Promise<boolean>
  online: (id: string) => boolean
}

// One document owns one session. Only a successful write can change the
// revision sent to players or consume a history entry.
export function createEncounterSession(initial: EncounterRecord, options: SessionOptions) {
  let record = initial
  let busy = false
  const history: Snapshot[] = []
  const snapshot = () => ({ record, busy, canUndo: history.length > 0 })
  const store = writable(snapshot())

  async function save(next: EncounterState): Promise<EncounterRecord | null> {
    try {
      return await encounters.save(next, record)
    } catch (error) {
      if (!(error instanceof MapConflict)) throw error
      const name = await options.copyName(next.name)
      return name ? encounters.save({ ...next, name }) : null
    }
  }

  async function persist(next: EncounterState | null, selectedId: Selection, undo = false) {
    if (busy || !next) return false
    busy = true
    store.set(snapshot())
    let saved: EncounterRecord | null = null
    try {
      saved = await save(next)
      if (!saved) return false
      if (undo) history.pop()
      else {
        history.push({ state: record.encounter, selectedId })
        if (history.length > 40) history.shift()
      }
      record = saved
      options.commit(record)
      return true
    } catch {
      // Publication may fail after IndexedDB has committed. Retrying the
      // same action would then spend resources or inflict damage twice.
      await options.failed(saved ? 'publish' : 'save')
      return !!saved
    } finally {
      busy = false
      store.set(snapshot())
    }
  }

  function apply(type: string, input: object, selectedId: Selection) {
    if (busy) return Promise.resolve(false)
    return persist(masterChange(record.encounter, type, input), selectedId)
  }

  async function receive(command: TableCommand, selectedId: Selection) {
    if (busy || command.version !== record.revision) return false
    const state = record.encounter
    if (command.kind !== 'offer') return persist(playerChange(state, command), selectedId)

    const owner = state.participants.find(p => p.id === command.id)
    if (owner?.team !== 'hero' || state.round || state.finished) return false
    const profile = publicProfile(command.profile)
    if (!profile || !await options.approve(owner, profile)) return false
    if (command.version !== record.revision || !options.online(owner.id)) return false
    // A remote replacement must stop writing to the local hero's sheet.
    const creature = { ...owner, sheetId: undefined, binding: undefined, ...profile }
    return apply('edit', { id: owner.id, creature }, selectedId)
  }

  async function undo() {
    const previous = history.at(-1)
    if (!previous || !await persist(previous.state, previous.selectedId, true)) return null
    return previous
  }

  return { subscribe: store.subscribe, apply, receive, undo }
}
