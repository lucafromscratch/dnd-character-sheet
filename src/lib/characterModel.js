// Modello puro del personaggio: valori predefiniti e normalizzazione (senza accesso a browser o storage).
import { v4 as uuidv4 } from 'uuid'
import { migrateLegacyCharacter } from './legacyMigration.js'
import { calculateCharacterArmorClass } from './armorClass.js'
import { withCatalogReferences } from './characterCatalog.js'
import { normalizeConcentration } from './concentration.js'
import { normalizeCombat, incapacitating } from './combatState.js'
import { isPortrait, isPortraitOriginal, portraitFrame } from './portrait.js'
import { hitDieSides } from './hitDice.js'

export const defaultCharacter = () => ({
  meta: { id: uuidv4(), createdAt: Date.now(), updatedAt: Date.now() },

  name: 'Nuovo personaggio',
  portrait: '',
  portraitOriginal: '',
  portraitFrame: null,
  speciesId: '',
  speciesChoices: {},
  speciesSpellChoices: {},
  speciesSpellcastingAbility: '',
  backgroundId: '',
  alignment: '',
  xp: 0,

  // Multiclass: array of { classId, level, subclassId }
  classes: [],

  abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },

  savingThrowProfs: { str: false, dex: false, con: false, int: false, wis: false, cha: false },
  // Skill proficiency is derived, not freely toggled: { skillId: [{ source: 'Fighter', level: 1|2 }, ...] }
  // Effective level = expertise (2) if any source grants it, else proficient (1) if any source, else 0.
  skillProfSources: {},
  // Optional per-skill overrides: { mode: 'proficiency', level: 0|1|2 } or { mode: 'bonus', value }
  skillOverrides: {},

  hp: { current: 10, max: 10, temp: 0 },
  ac: 10,
  acMode: 'manual',
  speed: 30, // in piedi (1,5 m = 5 ft); la distanza si mostra in metri o piedi secondo le preferenze
  initiativeBonus: 0,
  initiativeAddDex: true,
  hitDice: [], // [{ classId, die, total, current }] — one entry per class taken
  deathSaves: { successes: 0, failures: 0 },
  inspiration: false,
  exhaustion: 0,
  conditions: [],
  combat: null,
  concentration: null,
  hands: null, // null infers an initial grip from equipped items on older sheets

  // { id, name, ability, proficient, extraBonus, damageDice, extraDamageBonus, damageType, range, properties, mastery, notes }
  attacks: [],

  equipment: [], // { id, name, qty, weight, equipped, notes }
  currency: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 },

  spellcasting: { ability: '', slots: {}, spells: [] },

  // { id, name, description, source } — populated by wizard / level-up, editable after
  features: [],
  // Spent uses per limited-use feature, e.g. { second_wind: { used: 1 } }
  resources: {},
  // Options picked for choice features, e.g. { fighting_style: ['defense'] }
  featureChoices: {},
  // Class level and allocation for each ability score improvement.
  abilityChoices: [],

  personalityTraits: '', ideals: '', bonds: '', flaws: '', backstory: '',
  age: '', height: '', weight: '', eyes: '', skin: '', hair: '',

  armorProficiencies: [], weaponProficiencies: [], toolProficiencies: [], languages: '',
  weaponMasteries: [],

  notes: '',
  notesData: { entries: [], npcs: [] },
})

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
  const defaults = defaultCharacter()
  value = migrateLegacyCharacter(value)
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
    if (Number.isFinite(points)) merged.hp[key] = Math.max(key === 'max' ? 1 : 0, Math.floor(points))
  }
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

  for (const key of ['classes', 'attacks', 'equipment', 'features', 'abilityChoices', 'hitDice', 'conditions',
    'armorProficiencies', 'weaponProficiencies', 'toolProficiencies', 'weaponMasteries']) {
    if (!Array.isArray(merged[key])) merged[key] = []
  }
  merged.hitDice = merged.hitDice.map(row => {
    const sides = hitDieSides(row?.die)
    return sides ? { ...row, die: 'd' + sides } : row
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
