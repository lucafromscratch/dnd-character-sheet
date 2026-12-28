import { z } from 'zod'
import { v4 as uuid } from 'uuid'
import { get } from 'svelte/store'
import { t } from '../i18n/index.js'
import attribution from '../../public/ATTRIBUTION.txt?raw'
import { read, transaction } from '../lib/data/browserStorage.js'
import { customIn, putCustom } from '../lib/data/packageStorage.js'
import { idOf, recordFor, saveRecordsIn } from '../lib/characterArchive.js'
import { normalizeCharacter } from '../lib/characterModel.js'
import { exportSheet, importModels, prepareSheet } from '../lib/characterTransfer.js'
import { isPortrait, isPortraitOriginal, portraitFrame } from '../lib/portrait.js'
import { customCount, customGroups, customSchema, emptyCustom } from '../lib/customContent.js'
import { validCampaignData, normalizeCampaign } from '../lib/journal.js'
import { journalTransferIn } from '../lib/journalArchive.js'
import { masterBackupSchema, portableMaster } from '../lib/masterBackup.js'
import { masterLibraryIn, addMasterCopiesIn } from '../lib/mapLibrary.js'
import { applyLibrary, archiveFormat, copySheet } from './archive.js'

const stores = ['characters', 'characterCards', 'characterOriginals', 'archive', 'catalog']
const format = 'dnd-device-backup'
const version = 1
const masterFields = { maps: 'grid', monsters: 'creature', encounters: 'encounter' }
export class BackupChanged extends Error {}
export class MissingOriginal extends Error {}

const time = z.int().nonnegative()
const character = z.object({
  sheet: z.looseObject({}), opened: time.optional(), trashedAt: time.nullish(), hidden: z.boolean().optional(),
})
const campaignId = z.union([z.string().min(1), z.int().refine(n => n !== 0)])
const journals = z.object({
  version: z.literal(2), activeId: campaignId.nullable(),
  campaigns: z.array(z.looseObject({
    id: campaignId, name: z.string(), entries: z.array(z.unknown()), npcs: z.array(z.unknown()), places: z.array(z.unknown()),
  }).refine(validCampaignData)),
}).refine(({ campaigns, activeId }) => campaigns.length
  ? campaigns.some(c => c.id === activeId) && new Set(campaigns.map(c => String(c.id))).size === campaigns.length
  : activeId === null)
// The general file always contains the complete library. Defaults from
// partial Homebrew imports must not mask a missing collection here.
const completeLibrary = z.looseObject({
  data: z.looseObject(Object.fromEntries(customGroups.map(group => [group, z.array(z.unknown())]))),
}).pipe(customSchema)
const schema = z.object({
  format: z.literal(format), version: z.literal(version), exportedAt: z.iso.datetime(),
  characters: z.array(character), journals, homebrew: completeLibrary, master: masterBackupSchema,
})

function parse(input) {
  if (input?.format === format) {
    const data = schema.parse(input)
    const ids = new Set()
    for (const { sheet } of data.characters) {
      const id = sheet.meta?.id
      if (typeof id !== 'string' || !id.trim() || ids.has(id) || typeof sheet.name !== 'string' ||
          !Number.isFinite(sheet.hp?.current) || !Number.isFinite(sheet.hp?.max) ||
          !sheet.abilities || !Array.isArray(sheet.classes) || sheet.portraitKey) {
        throw new SyntaxError('Invalid character archive')
      }
      ids.add(id)
    }
    return data
  }
  // Old exports are partial transfers. Absent collections stay untouched.
  const data = { characters: [], journals: { campaigns: [], activeId: null }, homebrew: emptyCustom(),
    master: { maps: [], monsters: [], encounters: [] } }
  if (input?.format === archiveFormat && input.version === 1) {
    data.characters = z.array(character).min(1).parse(input.characters)
  } else if (input?.format === 'dnd-campaign-notes' && [1, 2].includes(input.version) && validCampaignData(input.notes)) {
    const campaign = normalizeCampaign(input.notes)
    data.journals = { campaigns: [campaign], activeId: campaign.id }
  } else if (input?.format === 'dnd-master-backup') {
    data.master = masterBackupSchema.parse(input)
  } else {
    data.homebrew = customSchema.parse(input)
  }
  return data
}

// Read only the four portable collections. In particular, never enumerate
// catalog packages, table link receipts, editor drafts or browser preferences.
async function snapshot(db, portraits = false) {
  const tr = get(t)
  const [characters, custom, journal, master] = await Promise.all([
    read((portraits ? db.characters : db.characterCards).getAll()), customIn(db.catalog),
    journalTransferIn(db.archive, tr('notes.importedTitle'), tr('notes.recoveredName')), masterLibraryIn(db.archive),
  ])
  const images = new Map()
  if (portraits) {
    const keys = new Set(characters.map(row => row.sheet.portraitKey).filter(Boolean))
    await Promise.all([...keys].map(async key => {
      const image = await read(db.characterOriginals.get(key))
      if (!isPortraitOriginal(image)) throw new MissingOriginal()
      images.set(key, image)
    }))
  }
  const sheets = characters.map(row => [idOf(row), row.revision, row.opened, row.hidden, row.trashedAt])
  const revisions = master.map(rows => rows.map(row => [row.id, row.revision]))
  const stamp = JSON.stringify([custom.revision, journal.stamp, sheets, revisions])
  return { characters, custom, journal, master, images, stamp }
}

function homebrew(custom) {
  return custom.library ? customSchema.parse(custom.library) : emptyCustom()
}

export async function exportDeviceBackup() {
  const local = await transaction(stores, 'readonly', db => snapshot(db, true))
  const library = homebrew(local.custom)
  const characters = local.characters.map(({ sheet, opened, trashedAt, hidden }) => {
    const portraitOriginal = local.images.get(sheet.portraitKey) ?? sheet.portraitOriginal
    const restored = applyLibrary(normalizeCharacter({ ...sheet, portraitOriginal }), library)
    return { sheet: exportSheet(restored, library, attribution), opened, trashedAt, hidden }
  })
  return {
    format, version, exportedAt: new Date().toISOString(), characters,
    journals: { version: 2, ...(local.journal.value ?? { activeId: null, campaigns: [] }) },
    homebrew: library, master: portableMaster(local.master),
  }
}

function prepare(data, local) {
  const original = homebrew(local.custom)
  const models = importModels(original, data.homebrew)
  let library = models.library
  const repairs = []
  const ids = new Set(local.characters.map(idOf))
  const characters = data.characters.map(({ sheet, ...metadata }, index) => {
    if ((sheet.portrait && !isPortrait(sheet.portrait)) ||
        (sheet.portraitOriginal && !isPortraitOriginal(sheet.portraitOriginal)) ||
        (sheet.portraitFrame && (!sheet.portraitOriginal || !portraitFrame(sheet.portraitFrame)))) {
      throw new SyntaxError('Invalid portrait')
    }
    const result = prepareSheet(sheet, library)
    if (!result.sheet) throw new SyntaxError('Invalid character')
    for (const change of result.repairs) repairs.push({ ...change, field: 'characters.' + index + '.' + change.field })
    library = result.library
    const id = result.sheet.meta.id
    const duplicate = ids.has(id)
    ids.add(id)
    return { sheet: applyLibrary(result.sheet, library), metadata, duplicate }
  })
  const known = new Set(local.journal.value?.campaigns.map(c => String(c.id)))
  const campaigns = data.journals.campaigns.map(c => ({
    campaign: normalizeCampaign(c), duplicate: known.has(String(c.id)),
  }))
  const counts = {}
  function count(key, rows) {
    counts[key] = { total: rows.length, duplicates: rows.filter(row => row.duplicate).length }
  }
  count('characters', characters)
  count('campaigns', campaigns)
  const added = customCount(library) - customCount(original)
  const reused = customCount(data.homebrew) - (customCount(models.library) - customCount(original))
  counts.homebrew = { total: added + reused, duplicates: reused }

  // Master exports intentionally have no local IDs. Match the portable
  // content one-to-one, preserving intentional identical copies in a file.
  const existing = masterBackupSchema.parse(portableMaster(local.master))
  const master = {}
  for (const [group, field] of Object.entries(masterFields)) {
    const remaining = new Map()
    for (const row of existing[group]) {
      const key = JSON.stringify(row[field])
      remaining.set(key, (remaining.get(key) ?? 0) + 1)
    }
    master[group] = data.master[group].map(row => {
      const key = JSON.stringify(row[field])
      const n = remaining.get(key) ?? 0
      if (n) remaining.set(key, n - 1)
      return { ...row, duplicate: n > 0 }
    })
    count(group, master[group])
  }

  async function restore(copies, copyName) {
    const include = row => copies || !row.duplicate
    const changes = characters.filter(include).map(({ sheet, metadata, duplicate }) => ({
      expected: null,
      record: { ...recordFor(duplicate ? copySheet(sheet, copyName(sheet.name)) : sheet), ...metadata },
    }))
    const additions = campaigns.filter(include).map(({ campaign, duplicate }) =>
      duplicate ? { ...campaign, id: uuid(), name: copyName(campaign.name) } : campaign)
    const selected = Object.fromEntries(Object.entries(master).map(([key, rows]) => [key, rows.filter(include)]))
    const result = await transaction(stores, 'readwrite', async db => {
      const current = await snapshot(db)
      if (current.stamp !== local.stamp) throw new BackupChanged()
      const rows = await saveRecordsIn(db, changes)
      if (added) await putCustom(db.catalog, current.custom.revision, library)
      current.journal.append(additions, data.journals.activeId)
      addMasterCopiesIn(db.archive, selected)
      return { rows, campaigns: additions.length, models: added }
    })
    if (additions.length) local.journal.committed()
    return result
  }
  const collisions = [
    ...characters.filter(row => row.duplicate).map(row => row.sheet.name),
    ...campaigns.filter(row => row.duplicate).map(row => row.campaign.name),
  ]
  return { counts, collisions, repairs, restore }
}

export async function previewDeviceBackup(input) {
  const data = parse(input)
  const local = await transaction(stores, 'readonly', db => snapshot(db))
  return prepare(data, local)
}
