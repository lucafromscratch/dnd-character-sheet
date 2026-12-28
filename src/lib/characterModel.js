// Modello puro del personaggio: valori predefiniti e normalizzazione (senza accesso a browser o storage).
import { defaultCharacter } from './characterDefaults.js'
import { migrateLegacyCharacter } from './legacyMigration.js'
import { calculateCharacterArmorClass } from './armorClass.js'
import { withCatalogReferences } from './characterCatalog.js'
import { normalizeConcentration } from './concentration.js'
import { normalizeCombat, incapacitating } from './combatState.js'
import { isPortrait, isPortraitOriginal, portraitFrame } from './portrait.js'
import { hitDieSides } from './hitDice.js'
import { whole } from './characterNumbers.js'

export { defaultCharacter }

/**
 * Saved and imported characters can come from older versions of the app or from
 * another tool, so every field the UI expects is filled in before the sheet
 * renders. Without this a partial JSON used to blank the whole app.
 */
export function normalizeCharacter(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  // A package selected in the character picker must never become a blank sheet
  // with an entire private catalog attached to its next export.
  if ((value.manifest?.schemaVersion != null && value.data) ||
      value.format === 'dnd-campaign-notes' || value.format === 'dnd-character-archive') return null
  return normalizeMigratedCharacter(migrateLegacyCharacter(value))
}

export function normalizeMigratedCharacter(value) {
  const defaults = defaultCharacter()
  const merged = { ...defaults, ...value }
  merged.portrait = isPortrait(value.portrait) ? value.portrait : ''
  merged.portraitOriginal = isPortraitOriginal(value.portraitOriginal) ? value.portraitOriginal : ''
  merged.portraitFrame = merged.portraitOriginal ? portraitFrame(value.portraitFrame) : null
  // Only the local storage layer can resolve a reference to an IndexedDB record.
  delete merged.portraitKey

  merged.meta = { ...defaults.meta, ...(value.meta || {}) }
  const id = value.meta?.id ?? value.id
  merged.meta.id = typeof id === 'string' && id.trim() ? id : Number.isSafeInteger(id) ? String(id) : defaults.meta.id
  merged.abilities = { ...defaults.abilities, ...(value.abilities || {}) }
  // Old sheets offered one editable total. Avoid adding Dexterity twice to a saved adjustment.
  merged.initiativeAddDex = value.initiativeAddDex ?? (Number(merged.initiativeBonus) === 0)
  merged.hp = { ...defaults.hp, ...(value.hp || {}) }
  // Le schede precedenti potevano contenere PF frazionari dopo un avanzamento.
  for (const key of ['max', 'current', 'temp']) {
    const points = merged.hp[key]
    if (Number.isFinite(points)) merged.hp[key] = whole(points, key === 'max' ? 1 : 0)
  }
  if (value.hp?.max == null) merged.hp.max = Math.max(merged.hp.max, merged.hp.current)
  merged.hp.current = Math.min(merged.hp.current, merged.hp.max)
  merged.currency = { ...defaults.currency, ...(value.currency || {}) }
  merged.deathSaves = { ...defaults.deathSaves, ...(value.deathSaves || {}) }
  merged.spellcasting = { ...defaults.spellcasting, ...(value.spellcasting || {}) }
  merged.notesData = { ...defaults.notesData, ...(value.notesData || {}) }
  merged.savingThrowProfs = { ...defaults.savingThrowProfs, ...(value.savingThrowProfs || {}) }
  merged.skillProfSources = { ...(value.skillProfSources || {}) }
  merged.skillOverrides = { ...(value.skillOverrides || {}) }
  merged.combat = normalizeCombat(value.combat)
  const hand = key => typeof key === 'string' && /^(equipment|attacks)\/.+/.test(key) ? key : null
  merged.hands = value.hands && typeof value.hands === 'object' && !Array.isArray(value.hands)
    ? { right: hand(value.hands.right), left: hand(value.hands.left) } : null
  delete merged.singleAttackSurge
  merged.resources = { ...(value.resources || {}) }
  merged.speciesChoices = { ...value.speciesChoices }
  merged.speciesSpellChoices = { ...value.speciesSpellChoices }
  merged.featureChoices = { ...(value.featureChoices || {}) }

  for (const key of ['classes', 'classGrants', 'attacks', 'equipment', 'features', 'abilityChoices', 'hitDice', 'conditions',
    'armorProficiencies', 'weaponProficiencies', 'toolProficiencies', 'weaponMasteries']) {
    if (!Array.isArray(merged[key])) merged[key] = []
  }
  merged.hitDice = merged.hitDice.map(row => {
    const sides = hitDieSides(row?.die)
    if (!sides) return row
    const total = whole(row.total ?? row.current ?? 0)
    return { ...row, die: 'd' + sides, total, current: whole(row.current ?? 0, 0, total) }
  })
  merged.concentration = merged.hp.current > 0 && !merged.conditions.some(id => incapacitating.includes(id))
    ? normalizeConcentration(value.concentration) : null
  merged.acMode = value.acMode === 'automatic' || (
    value.acMode !== 'manual' && Number(merged.ac) === calculateCharacterArmorClass(merged)
  ) ? 'automatic' : 'manual'
  if (!merged.spellcasting.slots || typeof merged.spellcasting.slots !== 'object') merged.spellcasting.slots = {}
  if (!Array.isArray(merged.spellcasting.spells)) merged.spellcasting.spells = []

  return withCatalogReferences(merged)
}
