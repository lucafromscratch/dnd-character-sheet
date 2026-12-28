// These projections are also used by the database upgrade, before any
// rule books are loaded. Keep IDs rather than labels tied to today's books.
const pick = (row, keys) => Object.fromEntries(keys.filter(k => row?.[k] !== undefined).map(k => [k, row[k]]))
const select = (rows, keys) => Array.isArray(rows) ? rows.map(row => pick(row, keys)) : []

export function characterCard(row) {
  const s = row.sheet
  const sheet = pick(s, ['name', 'speciesId', 'backgroundId', 'weaponMasteries', 'conditions',
    'toolProficiencies', 'featureChoices', 'portraitKey'])
  sheet.meta = pick(s.meta, ['id', 'updatedAt', 'catalogRefs'])
  if (s.hp) sheet.hp = pick(s.hp, ['current', 'max'])
  if (s.classes) sheet.classes = select(s.classes, ['classId', 'level', 'subclassId'])
  // Preserve the missing-content warning when the user changes manuals.
  if (s.features) sheet.features = select(s.features, ['id', 'source', 'customFeat'])
  if (s.equipment) sheet.equipment = select(s.equipment, ['ref']).filter(item => item.ref)
  if (s.attacks) sheet.attacks = select(s.attacks, ['weaponId', 'mastery']).filter(a => a.weaponId || a.mastery)
  if (s.spellcasting) sheet.spellcasting = { spells: select(s.spellcasting.spells, ['catalogId', 'spellList', 'source']) }
  if (s.skillProfSources) sheet.skillProfSources = Object.fromEntries(Object.entries(s.skillProfSources)
    .map(([id, entries]) => [id, select(entries, ['source'])]))
  return { ...pick(row, ['revision', 'opened', 'hidden', 'trashedAt', 'recovered']),
    ...(s.portrait && { hasPortrait: true }), sheet }
}

export const thumbnailKey = id => 'characterThumbnail:' + id

export function indexCharacter(db, row, previous) {
  const id = row.sheet.meta.id
  db.characterCards.put(characterCard(row))
  if (row.sheet.portrait) {
    if (previous?.sheet.portrait !== row.sheet.portrait) db.archive.put(row.sheet.portrait, thumbnailKey(id))
  } else if (previous?.hasPortrait || previous?.sheet.portrait) db.archive.delete(thumbnailKey(id))
}

export const mapCards = 'mapCard:'
export const encounterCards = 'encounterCard:'

export function indexMaster(archive, row) {
  const card = pick(row, ['id', 'updatedAt', 'revision'])
  if (row.grid) {
    card.grid = pick(row.grid, ['size', 'height', 'name', 'actor'])
    archive.put(card, mapCards + row.id)
  } else if (row.encounter) {
    const s = row.encounter
    card.name = s.name
    card.round = s.round
    card.finished = s.finished
    const participants = Array.isArray(s.participants) ? s.participants : []
    card.count = participants.length
    card.active = participants.find(p => p?.id === s.activeId)?.name
    archive.put(card, encounterCards + row.id)
  }
}

// A cursor keeps large sheets and raster images out of a single getAll().
// The version change and all its derived records commit or roll back together.
export function upgradeArchiveIndexes(tx) {
  const archive = tx.objectStore('archive')
  const db = { archive, characterCards: tx.objectStore('characterCards') }
  function visit(request, index) {
    request.onsuccess = () => {
      const cursor = request.result
      if (!cursor) return
      index(cursor.value)
      cursor.continue()
    }
  }
  visit(tx.objectStore('characters').openCursor(), row => indexCharacter(db, row))
  for (const prefix of ['masterMap:', 'masterEncounter:']) {
    visit(archive.openCursor(IDBKeyRange.bound(prefix, prefix + '\uffff')), row => indexMaster(archive, row))
  }
}
