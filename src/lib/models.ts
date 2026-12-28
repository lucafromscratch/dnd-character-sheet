// Normalized in-memory records. Imported JSON and network payloads still
// go through the runtime validators before they can be used as these types.
export type Ability = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha'
export type Scores = Record<Ability, number>
export type ClassLevel = { classId: string, level: number, subclassId: string }
export type ClassGrants = {
  classId: string, legacy?: boolean, multiclass?: boolean, hpBase?: number, hpAfter?: number, castingAbility?: string,
  abilities?: Record<string, number>, choices?: Record<string, string[]>,
  toolProficiencies?: string[], weaponProficiencies?: string[], armorProficiencies?: string[],
  savingThrowProfs?: string[], languages?: string[], weaponMasteries?: string[],
  spellIds?: string[], manualSpells?: string[],
}
type Hand = 'left' | 'right'
export type DeathSaves = { successes: number, failures: number, stable?: boolean, massive?: boolean }

export interface Weapon {
  id: string
  name: string
  category: string
  kind: string
  properties: { id: string, name: string, detail?: string }[]
  mastery: string
  damage: string
  damageType: string
}

export interface Spell {
  id: string
  name: string
  level: number
  school: string
  schoolId: string
  classes: string[]
  castingTime: string
  range: string
  duration: string
  components: string
  material?: string
  concentration?: boolean
  ritual?: boolean
  description?: string
  page?: number | null
}

export interface CharacterSpell extends Omit<Spell, 'schoolId' | 'classes'> {
  catalogId?: string | null
  prepared: boolean
  source?: string
  spellList?: string | null
}

export interface InventoryItem {
  id: string
  name: string
  ref?: string
  qty: number
  weight: number
  equipped: boolean
  notes: string
}

export interface CharacterAttack {
  id: string
  weaponId?: string
  name: string
  ability: Ability
  proficient: boolean
  automaticProficiency?: boolean
  extraBonus: number
  damageDice: string
  damageType: string
  extraDamageBonus: number
  range: string
  properties: string
  mastery: string
  notes: string
}

export interface Character {
  meta: { id: string, createdAt: number, updatedAt: number }
  name: string
  portrait: string
  portraitOriginal: string
  portraitFrame: { x: number, y: number, zoom: number } | null
  speciesId: string
  speciesChoices: Record<string, string>
  speciesSpellChoices: Record<string, string>
  speciesSpellcastingAbility: Ability | ''
  backgroundId: string
  alignment: string
  xp: number
  classes: ClassLevel[]
  classGrants?: ClassGrants[]
  abilities: Scores
  savingThrowProfs: Record<Ability, boolean>
  skillProfSources: Record<string, { source: string, level: 1 | 2 }[]>
  skillOverrides: Record<string, { mode: 'proficiency', level: 0 | 1 | 2 } | { mode: 'bonus', value: number }>
  hp: { current: number, max: number, temp: number }
  ac: number
  acMode: 'automatic' | 'manual'
  speed: number
  initiativeBonus: number
  initiativeAddDex: boolean
  hitDice: { classId: string, die: string, current: number, total: number }[]
  deathSaves: DeathSaves
  inspiration: boolean
  exhaustion: number
  ordeal?: number
  drained?: boolean
  conditions: string[]
  combat: CombatState | null
  concentration: { id: string, name: string, checks: number[] } | null
  hands: Record<Hand, string | null> | null
  attacks: CharacterAttack[]
  equipment: InventoryItem[]
  currency: Record<'cp' | 'sp' | 'ep' | 'gp' | 'pp', number>
  spellcasting: { ability: Ability | '', slots: Record<string, { used: number }>, spells: CharacterSpell[] }
  features: { id: string, name: string, description?: string, source: string, level?: number }[]
  resources: Record<string, { used: number }>
  featureChoices: Record<string, string[]>
  abilityChoices: { classId: string, level: number, bonuses: Partial<Scores> }[]
  personalityTraits: string
  ideals: string
  bonds: string
  flaws: string
  backstory: string
  age: string
  height: string
  weight: string
  eyes: string
  skin: string
  hair: string
  armorProficiencies: string[]
  weaponProficiencies: string[]
  toolProficiencies: string[]
  languages: string
  weaponMasteries: string[]
  notes: string
  notesData: { entries: unknown[], npcs: unknown[] }
}

export interface BattleGrid {
  size: number
  height?: number
  actor: number
  tiles: Record<number, string>
  name?: string
  background?: { src: string, width: number, height: number, ratio: number, x: number, y: number, opacity: number }
}

export interface CombatLogEntry {
  id: string
  name?: string
  detail?: string
  hit?: boolean
  feet?: number
  cost?: number
  direction?: string
  hand?: Hand
  mode?: 'melee' | 'throw'
}

export interface CombatState {
  turn: number
  grid: BattleGrid | null
  ammoSpent: { id: string, ref: string, used: number }[]
  thrownWeapons: {
    id: string, ref: string | null, used: number, name: string, groundId: string,
    position: { x: number, y: number } | null
  }[]
  thrownLight: string[]
  waiting: boolean
  action: boolean
  bonus: boolean
  reaction: boolean
  surge: boolean
  surgeUsed: boolean
  interactionUsed: boolean
  pickedUpBefore: boolean
  canPickUpAfter: boolean
  ready: { trigger: string, response: string } | null
  attacks: number
  light: string[]
  nickSources: string[]
  fired: string[]
  extra: boolean
  strike: {
    weapon: string, hit: boolean | null, targetCell?: number, hand?: Hand,
    thrown: boolean, maneuver: boolean, mastery: boolean, grantsNick: boolean
  } | null
  canSweep: boolean
  cleaved: boolean
  relentless: boolean
  evasive: number
  slotUsed: boolean
  spent: number
  dashes: number
  difficult: boolean
  aiming: boolean
  stationary: boolean
  stoppedTarget: boolean
  protecting: boolean
  defense: number
  allyDefense: number
  log: CombatLogEntry[]
}

export interface Participant {
  id: string
  name: string
  group: string
  team: 'hero' | 'ally' | 'monster'
  number: number
  cell: number | null
  initiative: number | null
  roll: number[]
  out: boolean
  ac: number
  hp: number
  maxHp: number
  temp: number
  speed: number
  attacks: { name: string, hit: number, damage: string, range: number, long: number }[]
  attacksPerTurn: number
  deathSaves?: DeathSaves
  deathChecks?: boolean
  deathRound?: number
  deathTurn?: string | null
  deathUnknown?: boolean
  recoverAt?: number
  drained?: boolean
  effects?: { key: string }[]
  deathRoll?: { mode?: 'normal' | 'advantage' | 'disadvantage', bonus?: number, survivor?: boolean }
  sheetId?: string
  binding?: string
}

export interface EncounterState {
  name: string
  grid: BattleGrid
  participants: Participant[]
  activeId: string | null
  round: number
  acted: string[]
  spent: number
  finished: boolean
  interrupt?: { id: string } | null
}

export interface MasterEntry {
  id: string
  revision: string
  updatedAt: number
}

export type MasterPayload = { grid: BattleGrid, encounter: EncounterState, creature: Partial<Participant> }
export type MasterRecord<K extends keyof MasterPayload> = MasterEntry & Pick<MasterPayload, K>
export type EncounterRecord = MasterRecord<'encounter'>
export type MapCard = Pick<MasterEntry, 'id' | 'revision'> & {
  grid?: Pick<BattleGrid, 'size' | 'height' | 'actor' | 'name'>
}

// The relay supplies the seat and revision. An offer is untrusted until
// publicProfile validates it and the GM accepts it.
type Grip = { kind: 'grip', side?: Hand, slot?: number, object?: string } & (
  | { operation: 'give', target: string, amount: number }
  | { operation: 'draw' | 'stow' | 'drop' | 'pickup' | 'keep' | 'return' | 'don' | 'doff' | 'cancelArmor' }
)
export type TableCommand = { op: 'command', id: string, version: string } & (
  | { kind: 'offer', profile: unknown }
  | { kind: 'react' | 'escape', index: number }
  | { kind: 'disengage', bonus: boolean }
  | { kind: 'aid', target: string, index: number, amount: number }
  | { kind: 'use', index: number, amount: number }
  | { kind: 'cast', index: number, payment: number, cells: number[], damageType?: string }
  | { kind: 'technique', move: string, free?: boolean, self?: boolean, attack?: number, cell?: number }
  | { kind: 'move', cell: number }
  | { kind: 'attack', target: string, attack: number }
  | { kind: 'next' | 'stand' | 'releaseFocus' | 'extendRage' }
  | Grip
)
