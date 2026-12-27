import { v4 as uuid } from 'uuid'
import { read, transaction } from './data/browserStorage.js'
import { normalizeCampaign, validCampaignData } from './journal.js'

const indexKey = 'journals'
const campaignKey = id => 'journalCampaign:' + id
export class JournalConflict extends Error {}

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

// Each campaign has its own record. A single revision protects the selection,
// campaign order and deletions as well as the contents changed by this edit.
function write(archive, previous, value, revision = uuid()) {
  const { campaigns, activeId } = value
  const ids = campaigns.map(c => c.id)
  checkIds(ids)
  if (!ids.includes(activeId)) throw new Error('Missing active campaign')
  const before = new Map(previous?.campaigns.map(c => [c.id, c]))
  for (const campaign of campaigns) {
    if (before.get(campaign.id) !== campaign) archive.put(campaign, campaignKey(campaign.id))
    before.delete(campaign.id)
  }
  for (const id of before.keys()) archive.delete(campaignKey(id))
  archive.put({ activeId, ids, revision }, indexKey)
  return { revision, value }
}

// A page can close before IndexedDB commits. Leave a synchronous, per-document
// delta, never a copy of every campaign on each keystroke.
const prefix = 'dnd-character-sheet.notes.pending.v1.'
const draftKey = prefix + uuid()
let draftWritten = false

export function keepJournalDraft(previous, writing, batch, value) {
  const before = new Map(previous.value.campaigns.map(c => [c.id, c]))
  const inFlight = writing && new Map(writing.value.campaigns.map(c => [c.id, c]))
  const draft = {
    base: previous.revision, writing: writing?.revision, revision: batch?.revision ?? writing?.revision ?? uuid(),
    activeId: value.activeId, ids: value.campaigns.map(c => c.id),
    campaigns: value.campaigns.filter(c => !previous.revision || before.get(c.id) !== c || (inFlight && inFlight.get(c.id) !== c)),
  }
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
  if (current.revision === draft.revision) return current
  if (draft.campaigns.length) checkIds(draft.campaigns.map(c => c.id))
  const changes = draft.campaigns.map(c => normalizeCampaign(c, title))
  if (current.revision === draft.base || current.revision === draft.writing) {
    const byId = new Map([...current.value.campaigns, ...changes].map(c => [c.id, c]))
    const campaigns = draft.ids.map(id => byId.get(id))
    if (campaigns.includes(undefined)) throw new Error('Missing campaign in draft')
    return { revision: draft.revision, value: { activeId: draft.activeId, campaigns } }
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
  return { revision: uuid(), value: { ...current.value, campaigns }, recovered: true }
}

export async function loadJournalArchive(current, title, recoveredName) {
  let original
  const cleanup = []
  try {
    const result = await transaction(['archive'], 'readwrite', async ({ archive }) => {
      const index = await read(archive.get(indexKey))
      if (index === undefined) {
        // Only the first tab migrates. Never delete or rewrite the originals.
        original = { revision: null, value: legacyJournals(current, title) }
      } else {
        checkIds(index.ids)
        if (!index.revision || !index.ids.includes(index.activeId)) throw new Error('Invalid journal revision')
        const campaigns = await Promise.all(index.ids.map(id => read(archive.get(campaignKey(id)))))
        if (campaigns.some((c, i) => c?.id !== index.ids[i])) throw new Error('Missing campaign')
        original = { revision: index.revision, value: campaignsOf({ ...index, campaigns }, title) }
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
        latest = write(archive, original.revision ? original.value : null, latest.value, latest.revision ?? uuid())
      }
      return { ...latest, warning }
    })
    for (const [key, raw] of cleanup) {
      try { if (localStorage.getItem(key) === raw) localStorage.removeItem(key) } catch { /* keep the copy */ }
    }
    return result
  } catch (error) {
    // If writing a recovery copy fails (e.g. quota), the last complete
    // archive remains readable. Keep all drafts for the next opening.
    if (!original) throw error
    if (original.revision) return { ...original, warning: 'recoveryError' }
    return { ...original, error }
  }
}

export function storeJournalArchive(previous, value, revision) {
  return transaction(['archive'], 'readwrite', async ({ archive }) => {
    const index = await read(archive.get(indexKey))
    // Another window may already have replayed this exact pending snapshot.
    if (revision && index?.revision === revision) return { revision, value }
    if (previous.revision === null ? index !== undefined : index?.revision !== previous.revision) throw new JournalConflict()
    return write(archive, previous.revision ? previous.value : null, value, revision)
  })
}
