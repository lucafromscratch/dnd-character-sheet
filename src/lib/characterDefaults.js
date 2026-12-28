// @ts-check
import { v4 as uuidv4 } from 'uuid'

/** @returns {import('./models').Character} */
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
  classGrants: [],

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
