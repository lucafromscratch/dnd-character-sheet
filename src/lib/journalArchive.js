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
function write(archive, previous, value) {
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
  const revision = uuid()
  archive.put({ activeId, ids, revision }, indexKey)
  return { revision, value }
}

export async function loadJournalArchive(current, title) {
  let legacy
  try {
    return await transaction(['archive'], 'readwrite', async ({ archive }) => {
      const index = await read(archive.get(indexKey))
      if (index === undefined) {
        // Only the first tab migrates. Never delete or rewrite the originals.
        legacy = legacyJournals(current, title)
        return write(archive, null, legacy)
      }
      checkIds(index.ids)
      if (!index.revision || !index.ids.includes(index.activeId)) throw new Error('Invalid journal revision')
      const campaigns = await Promise.all(index.ids.map(id => read(archive.get(campaignKey(id)))))
      if (campaigns.some((c, i) => c?.id !== index.ids[i])) throw new Error('Missing campaign')
      return { revision: index.revision, value: campaignsOf({ ...index, campaigns }, title) }
    })
  } catch (error) {
    // A readable legacy journal is still useful for export if the disk is full.
    if (!legacy) throw error
    return { value: legacy, revision: null, error }
  }
}

export function storeJournalArchive(previous, value) {
  return transaction(['archive'], 'readwrite', async ({ archive }) => {
    const index = await read(archive.get(indexKey))
    if (previous.revision === null ? index !== undefined : index?.revision !== previous.revision) throw new JournalConflict()
    return write(archive, previous.revision ? previous.value : null, value)
  })
}
