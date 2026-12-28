import { writable } from 'svelte/store'
import { encounters, MapConflict } from './mapLibrary.js'
import { masterChange, playerChange, publicProfile } from './liveTable.js'
import { detached } from './creatures.js'
import { changeLink, type prepareLink } from './tableSheet.js'
import { CharacterConflict } from './characterArchive.js'
import type { EncounterRecord, EncounterState, Participant, TableCommand } from './models'

type Selection = string | undefined
type Snapshot = { state: EncounterState, selectedId: Selection }
type Profile = NonNullable<ReturnType<typeof publicProfile>>
type Link = ReturnType<typeof prepareLink>
type LinkChange = { previous?: string, link?: Link }
interface SessionOptions {
  commit: (record: EncounterRecord) => void
  copyName: (name: string) => Promise<string | null>
  failed: (phase: 'save' | 'publish' | 'link') => Promise<void>
  approve: (owner: Participant, profile: Profile) => Promise<boolean>
  online: (id: string) => boolean
}

function independent(state: EncounterState, name: string) {
  return { ...state, name, participants: state.participants.map(p => detached(p)) }
}

// One document owns one session. Only a successful write can change the
// revision sent to players or consume a history entry.
export function createEncounterSession(initial: EncounterRecord, options: SessionOptions) {
  let record = initial
  let busy = false
  const history: Snapshot[] = []
  const snapshot = () => ({ record, busy, canUndo: history.length > 0 })
  const store = writable(snapshot())

  async function save(next: EncounterState, change?: LinkChange): Promise<EncounterRecord | null> {
    try {
      const update = change && changeLink('master/' + record.id, change.previous, change.link)
      return await encounters.save(next, record, update)
    } catch (error) {
      if (!(error instanceof MapConflict)) throw error
      const name = await options.copyName(next.name)
      return name ? encounters.save(independent(next, name)) : null
    }
  }

  async function persist(next: EncounterState | null, selectedId: Selection, undo = false, change?: LinkChange) {
    if (busy || !next) return false
    busy = true
    store.set(snapshot())
    let saved: EncounterRecord | null = null
    try {
      saved = await save(next, change)
      if (!saved) return false
      if (undo) history.pop()
      else if (!change || change.link) {
        history.push({ state: record.encounter, selectedId })
        if (history.length > 40) history.shift()
      }
      // History belongs to the new document too. Undo must never revive
      // a revoked binding, including on an earlier version of this pawn.
      for (const entry of history) {
        if (saved.id !== record.id) entry.state = independent(entry.state, saved.encounter.name)
        else if (change?.previous) entry.state = { ...entry.state, participants: entry.state.participants
          .map(p => p.binding === change.previous ? detached(p) : p) }
      }
      record = saved
      options.commit(record)
      return true
    } catch (error) {
      // Publication may fail after IndexedDB has committed. Retrying the
      // same action would then spend resources or inflict damage twice.
      await options.failed(saved ? 'publish' : error instanceof CharacterConflict ? 'link' : 'save')
      return !!saved
    } finally {
      busy = false
      store.set(snapshot())
    }
  }

  function apply(type: string, input: object, selectedId: Selection, link?: Link) {
    if (busy) return Promise.resolve(false)
    const state = record.encounter
    const next = masterChange(state, type, input)
    if (!link || !next) return persist(next, selectedId)
    const hero = next.participants.find((p: Participant) => p.binding === link.binding)
    if (!hero || hero.team !== 'hero' || hero.sheetId !== link.sheetId ||
        next.participants.some((p: Participant) => p !== hero && p.sheetId === link.sheetId)) return Promise.resolve(false)
    const old = state.participants.find(p => p.id === hero.id)
    if (old?.binding && !old.sheetId) return Promise.resolve(false)
    return persist(next, selectedId, false, { previous: old?.binding, link })
  }

  function disconnect(pawn: Participant) {
    const state = record.encounter
    if (!pawn.sheetId || !state.participants.includes(pawn)) return Promise.resolve(false)
    const participants = state.participants.map(p => p === pawn ? detached(p) : p)
    return persist({ ...state, participants }, pawn.id, false, { previous: pawn.binding })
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
    if (!previous) return null
    const removed = record.encounter.participants.find(p => p.sheetId && p.binding &&
      !previous.state.participants.some(old => old.binding === p.binding))
    const change = removed && { previous: removed.binding }
    if (!await persist(previous.state, previous.selectedId, true, change)) return null
    return { ...previous, state: record.encounter }
  }

  return { subscribe: store.subscribe, apply, receive, disconnect, undo }
}
