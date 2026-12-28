import { v4 as uuid } from 'uuid'
import { read, transaction } from './data/browserStorage.js'
import { normalizeCampaign, validCampaignData } from './journal.js'

const indexKey = 'journals'
const campaignKey = id => 'journalCampaign:' + id
export class JournalConflict extends Error {
  constructor(ids = []) {
    super('Journal conflict')
    this.ids = ids
  }
}

function campaignsOf(saved, title) {
  if (!Array.isArray(saved?.campaigns) || !saved.campaigns.length) throw new Error('Empty journal archive')
  const campaigns = saved.campaigns.map(c => {
    if (!validCampaignData(c)) throw new Error('Invalid campaign')
    return normalizeCampaign(c, title)
  })
  checkIds(campaigns.map(c => c.id))
  const activeId = campaigns.find(c => c.id === saved.activeId)?.id ?? campaigns[0].id
  return { campaigns, activeId }
}

function legacyJournals(current, title) {
  const saved = localStorage.getItem('dnd-character-sheet.notes.v2')
  if (saved !== null) return campaignsOf(JSON.parse(saved), title)
  const legacy = JSON.parse(localStorage.getItem('dnd-character-sheet.notes.v1') ?? 'null')
  const source = legacy ?? current?.notesData ?? { entries: [] }
  const empty = !source.entries?.length && !source.npcs?.length && !source.places?.length
  const campaign = !legacy && empty ? { ...source, legacyText: current?.notes } : source
  return campaignsOf({ campaigns: [campaign] }, title)
}

function checkIds(ids) {
  if (!Array.isArray(ids) || !ids.length || ids.some(id => !id || !['string', 'number'].includes(typeof id)) ||
      new Set(ids.map(String)).size !== ids.length) throw new Error('Invalid journal index')
}

// The last transaction token keeps old emergency drafts readable. Only the
// index (order and selection) and the campaigns actually edited advance their
// respective versions. Entries are pairs so numeric IDs stay distinct.
const byId = value => new Map(value.campaigns.map(c => [c.id, c]))
const idsOf = value => value.campaigns.map(c => c.id)
const sameOrder = (a, b) => a.length === b.length && a.every((id, i) => id === b[i])

export function journalSnapshot(previous, value, revision) {
  const ids = idsOf(value)
  checkIds(ids)
  if (!ids.includes(value.activeId)) throw new Error('Missing active campaign')
  const before = previous && byId(previous.value)
  const sameIndex = previous?.value.activeId === value.activeId && sameOrder(ids, idsOf(previous.value))
  const revisions = new Map(value.campaigns.map(c => [c.id,
    before?.get(c.id) === c ? previous.revisions.get(c.id) : revision]))
  return { revision, indexRevision: sameIndex ? previous.indexRevision : revision, revisions, value }
}

async function readSnapshot(archive, title, cached) {
  const index = await read(archive.get(indexKey))
  if (index === undefined) return null
  const { ids, activeId, revision, indexRevision = revision } = index
  checkIds(ids)
  if (!revision || !indexRevision || !ids.includes(activeId)) throw new Error('Invalid journal revision')
  // An old archive used one token for everything. Upgrade on the next write.
  const revisions = new Map(index.revisions ?? ids.map(id => [id, revision]))
  const before = cached && byId(cached.value)
  const campaigns = await Promise.all(ids.map(async id => {
    const token = revisions.get(id)
    if (!token || typeof token !== 'string') throw new Error('Missing campaign revision')
    if (cached?.revisions?.get(id) === token) return before.get(id)
    const campaign = await read(archive.get(campaignKey(id)))
    if (campaign?.id !== id || !validCampaignData(campaign)) throw new Error('Missing campaign')
    return normalizeCampaign(campaign, title)
  }))
  return { revision, indexRevision, revisions, value: { campaigns, activeId } }
}

function write(archive, previous, next) {
  const { value, revision, indexRevision, revisions } = next
  const { campaigns, activeId } = value
  for (const campaign of campaigns) {
    if (previous?.revisions.get(campaign.id) !== revisions.get(campaign.id)) {
      archive.put(campaign, campaignKey(campaign.id))
    }
  }
  for (const id of previous?.revisions.keys() ?? []) {
    if (!revisions.has(id)) archive.delete(campaignKey(id))
  }
  archive.put({ activeId, ids: idsOf(value), revision, indexRevision, revisions: [...revisions] }, indexKey)
  return next
}

function delta(previous, value, revision, writing) {
  const before = byId(previous.value)
  const inFlight = writing && byId(writing.value)
  const versions = new Map(previous.revisions)
  // Include additions subsequently deleted while the first write was pending.
  if (inFlight) for (const id of inFlight.keys()) if (!versions.has(id)) versions.set(id, null)
  return {
    revision, base: previous.revision, writing: writing?.revision, versions: [...versions],
    baseIndex: previous.indexRevision, baseActive: previous.value.activeId,
    activeId: value.activeId, ids: idsOf(value),
    campaigns: value.campaigns.filter(c => !previous.revision || before.get(c.id) !== c || (inFlight && inFlight.get(c.id) !== c)),
  }
}

// Reapply just this window's changes under the IndexedDB write lock. Never
// replay an entire stale index over additions or deletions in another window.
function merge(current, change, resolution, suffix, confirmed) {
  const { ids, revision, activeId } = change
  const versions = new Map(change.versions)
  const rows = byId(current.value)
  const conflicts = new Set()
  const matches = id => {
    const token = current.revisions.get(id)
    return token === (versions.get(id) ?? undefined) || (change.writing && token === change.writing) || token === revision
  }
  const removed = [...versions.keys()].filter(id => !ids.includes(id) && rows.has(id))
  for (const id of removed) {
    if (matches(id)) rows.delete(id)
    else conflicts.add(id)
  }
  let selected = activeId
  for (const c of change.campaigns) {
    if (matches(c.id)) {
      if (current.revisions.get(c.id) !== revision) rows.set(c.id, c)
      continue
    }
    conflicts.add(c.id)
    if (resolution !== 'copy' && resolution !== 'recover') continue
    const id = revision + ':' + c.id
    if (!rows.has(id)) rows.set(id, { ...c, id, name: [c.name, suffix].filter(Boolean).join(' · ') })
    if (resolution === 'copy' && selected === c.id) selected = id
  }
  // Two windows may each have tried to remove the last remaining campaign.
  if (!rows.size) {
    for (const id of removed) conflicts.add(id)
    if (resolution) return current
  }
  if (conflicts.size && (!resolution || (confirmed && [...conflicts].some(id => !confirmed.includes(id))))) {
    throw new JournalConflict([...conflicts])
  }
  const sameIndex = change.baseIndex === current.indexRevision || change.writing === current.indexRevision
  const campaigns = sameIndex && !conflicts.size && ids.length === rows.size && ids.every(id => rows.has(id))
    ? ids.map(id => rows.get(id)) : [...rows.values()]
  const switchTo = selected !== change.baseActive && rows.has(selected)
  const persisted = switchTo ? selected : rows.has(current.value.activeId) ? current.value.activeId : campaigns[0].id
  const result = journalSnapshot(current, { campaigns, activeId: persisted }, revision)
  if (conflicts.size && resolution === 'recover') result.recovered = true
  return result
}

// The last selection is used on startup. A remote window changing its own
// selection should not move the cursor in an already open editor.
function localSelection(snapshot, id) {
  return snapshot.revisions.has(id)
    ? { ...snapshot, value: { ...snapshot.value, activeId: id } } : snapshot
}

export function refreshJournalArchive(previous, title) {
  return transaction(['archive'], 'readonly', async ({ archive }) => {
    const latest = await readSnapshot(archive, title, previous)
    if (!latest) throw new Error('Missing journal archive')
    return localSelection(latest, previous.value.activeId)
  })
}

// A page can close before IndexedDB commits. Leave a synchronous, per-document
// delta, never a copy of every campaign on each keystroke.
const prefix = 'dnd-character-sheet.notes.pending.v1.'
const draftKey = prefix + uuid()
let draftWritten = false

export function keepJournalDraft(previous, writing, batch, value) {
  const draft = delta(previous, value, batch?.revision ?? writing?.revision ?? uuid(), writing)
  localStorage.setItem(draftKey, JSON.stringify(draft))
  draftWritten = true
}

export function clearJournalDraft() {
  if (!draftWritten) return
  try {
    localStorage.removeItem(draftKey)
    draftWritten = false
  } catch { /* unavailable */ }
}

function pendingDrafts() {
  const drafts = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key?.startsWith(prefix)) drafts.push([key, localStorage.getItem(key)])
    }
  } catch { /* IndexedDB is still usable without localStorage */ }
  return drafts
}

function applyDraft(current, raw, title, recoveredName) {
  const draft = JSON.parse(raw)
  checkIds(draft.ids)
  if ((draft.base !== null && typeof draft.base !== 'string') ||
      (draft.writing != null && typeof draft.writing !== 'string') ||
      !draft.ids.includes(draft.activeId) || typeof draft.revision !== 'string' || !draft.revision ||
      !Array.isArray(draft.campaigns) || draft.campaigns.some(c => !validCampaignData(c) || !draft.ids.includes(c.id))) {
    throw new Error('Invalid journal draft')
  }
  // A later edit to an unrelated campaign can advance the archive token
  // before the original window clears its draft. The write was atomic.
  if (current.revision === draft.revision || current.indexRevision === draft.revision ||
      [...current.revisions.values()].includes(draft.revision)) return current
  if (draft.campaigns.length) checkIds(draft.campaigns.map(c => c.id))
  const changes = draft.campaigns.map(c => normalizeCampaign(c, title))
  if (draft.versions && current.revision) {
    if (!Array.isArray(draft.versions) || draft.versions.some(pair => !Array.isArray(pair) || pair.length !== 2 ||
        (pair[1] !== null && typeof pair[1] !== 'string'))) throw new Error('Invalid campaign versions')
    checkIds(draft.versions.map(([id]) => id))
    const known = new Set([...draft.versions.map(([id]) => id), ...changes.map(c => c.id)])
    if (draft.ids.some(id => !known.has(id))) throw new Error('Missing campaign in draft')
    return merge(current, { ...draft, campaigns: changes }, 'recover', recoveredName)
  }
  if (current.revision === draft.base || current.revision === draft.writing) {
    const byId = new Map([...current.value.campaigns, ...changes].map(c => [c.id, c]))
    const campaigns = draft.ids.map(id => byId.get(id))
    if (campaigns.includes(undefined)) throw new Error('Missing campaign in draft')
    return journalSnapshot(current.revision ? current : null, { activeId: draft.activeId, campaigns }, draft.revision)
  }
  // An unrelated revision won. Preserve edits as separate campaigns without
  // replaying stale deletions or switching away from the latest active campaign.
  const campaigns = [...current.value.campaigns]
  for (const change of changes) {
    const id = draft.revision + ':' + change.id
    if (campaigns.some(c => c.id === id)) continue
    const name = [change.name, recoveredName].filter(Boolean).join(' · ')
    campaigns.push({ ...change, id, name })
  }
  if (campaigns.length === current.value.campaigns.length) return current
  return { ...journalSnapshot(current.revision ? current : null, { ...current.value, campaigns }, uuid()), recovered: true }
}

function clearRecovered(drafts) {
  for (const [key, raw] of drafts) {
    try { if (localStorage.getItem(key) === raw) localStorage.removeItem(key) } catch { /* keep the copy */ }
  }
}

// Preview and export must not migrate legacy notes, consume a recovery
// draft or create an empty campaign on a new device.
export async function journalTransferIn(archive, title, recoveredName) {
  const original = await readSnapshot(archive, title)
  const pending = pendingDrafts()
  const legacy = !original && typeof localStorage !== 'undefined'
    ? localStorage.getItem('dnd-character-sheet.notes.v2') ?? localStorage.getItem('dnd-character-sheet.notes.v1')
    : null
  let latest = original
  if (!latest && (legacy !== null || pending.length)) latest = journalSnapshot(null, legacyJournals(null, title), null)
  for (const [, raw] of pending) latest = applyDraft(latest, raw, title, recoveredName)
  return {
    value: latest?.value, stamp: [original?.revision, legacy, pending],
    append(campaigns, activeId) {
      if (!campaigns.length) return
      const value = {
        campaigns: [...(latest?.value.campaigns ?? []), ...campaigns],
        activeId: latest?.value.activeId ?? activeId,
      }
      write(archive, original, journalSnapshot(original, value, uuid()))
    },
    committed() { clearRecovered(pending) },
  }
}

export async function loadJournalArchive(current, title, recoveredName) {
  let original
  const cleanup = []
  try {
    const result = await transaction(['archive'], 'readwrite', async ({ archive }) => {
      original = await readSnapshot(archive, title)
      if (!original) {
        // Only the first tab migrates. Never delete or rewrite the originals.
        original = journalSnapshot(null, legacyJournals(current, title), null)
      }
      let latest = original
      let warning
      for (const [key, raw] of pendingDrafts()) {
        try {
          latest = applyDraft(latest, raw, title, recoveredName)
          if (latest.recovered && !warning) warning = 'recovered'
          cleanup.push([key, raw])
        } catch { warning = 'recoveryError' }
      }
      if (!original.revision || latest !== original) {
        if (!latest.revision) latest = journalSnapshot(null, latest.value, uuid())
        write(archive, original.revision ? original : null, latest)
      }
      return { ...latest, warning, restored: latest !== original && !!original.revision }
    })
    clearRecovered(cleanup)
    return result
  } catch (error) {
    // If writing a recovery copy fails (e.g. quota), the last complete
    // archive remains readable. Keep all drafts for the next opening.
    if (!original) throw error
    if (original.revision) return { ...original, warning: 'recoveryError' }
    return { ...original, error }
  }
}

export function storeJournalArchive(previous, value, revision = uuid(), { resolution, suffix, title, confirmed } = {}) {
  const change = delta(previous, value, revision)
  checkIds(change.ids)
  if (!change.ids.includes(value.activeId)) throw new Error('Missing active campaign')
  return transaction(['archive'], 'readwrite', async ({ archive }) => {
    const current = await readSnapshot(archive, title, previous)
    if (!current && previous.revision === null) return write(archive, null, journalSnapshot(null, value, revision))
    if (!current) throw new JournalConflict()
    if (current.revision === revision) return localSelection(current, value.activeId)
    const next = merge(current, change, resolution, suffix, confirmed)
    if (next !== current) write(archive, current, next)
    return resolution === 'copy' && next.revisions.has(revision + ':' + value.activeId)
      ? next : localSelection(next, value.activeId)
  })
}
