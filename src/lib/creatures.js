import { prepareRoll } from './dice.js'
import { attackInTurn, rollRules, unarmedAttack } from './rollRules.js'
import { weaponConditions } from './rollGrants.js'
import { combatOptions } from './combatOptions.js'
import { weaponRange } from './gridAttacks.js'
import { getSpecies } from './dataAccess.js'
import { tableCounters } from './tableCounters.js'
import { powerProfile } from './spellProfiles.js'
import { abilities } from './tableEffects.js'
import { saveSchema } from './tableLife.js'
import { calculateCharacterArmorClass } from './armorClass.js'
import { gearProfile } from './tableGear.js'
import { abilityMod, proficiencyBonus, totalLevel } from './dndCalc.js'
import { conditionTypes, damageLists, damageTypes, normalizeType, sheetDefenses } from './tableDamage.js'
import { baseId } from './data/sourceIndex.js'

export const sizes = ['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan']
export const modes = ['normal', 'advantage', 'disadvantage']
export const teams = ['hero', 'ally', 'monster']
export const side = creature => Math.max(1, sizes.indexOf(creature.size) - 1)
export const integer = (n, min, max) => Number.isInteger(n) && n >= min && n <= max

// A copied combat profile never carries permission to update a personal sheet.
/** @template {object} T
 * @param {T} original */
export function detached(original) {
  const profile = { ...original }
  delete profile.sheetId
  delete profile.binding
  return profile
}

export function blankCreature(team = 'monster') {
  return { name: '', team, size: 'medium', maxHp: 10, hp: 10, temp: 0, ac: 10, speed: 30,
    bonus: 0, mode: 'normal', notes: '', attacks: [], attacksPerTurn: 1,
    resistances: [], immunities: [], vulnerabilities: [], conditionImmunities: [],
    saves: Object.fromEntries(abilities.map(k => [k, 0])), athletics: 0, medicine: 0, spells: [], humanoid: team === 'hero' }
}

export function validCreature(p) {
  return !!p?.name?.trim() && teams.includes(p.team) && sizes.includes(p.size) && modes.includes(p.mode)
    && integer(p.maxHp, 1, 99999) && integer(p.hp, 0, p.maxHp) && integer(p.temp, 0, 99999)
    && integer(p.ac, 0, 99) && integer(p.speed, 0, 9999) && integer(p.bonus, -99, 99)
    && integer(p.attacksPerTurn ?? 1, 1, 20)
    && abilities.every(k => integer(p.saves?.[k] ?? 0, -99, 99))
    && integer(p.athletics ?? 0, -99, 99) && integer(p.medicine ?? 0, -99, 99)
    && damageLists.every(key => (p[key] ?? []).every(type => damageTypes.includes(type)))
    && (p.conditionImmunities ?? []).every(key => conditionTypes.includes(key))
    && (p.spells ?? []).every(spell => integer(spell.dc, 1, 99) && integer(spell.hit, -99, 99)
      && integer(spell.rounds, 1, 14400) && (!spell.custom ||
        ((!spell.custom.dice && !spell.custom.attack || prepareRoll({ formula: spell.custom.dice, critical: true }))
        && integer(spell.custom.count, 1, 32) && integer(spell.custom.radius, 1, 9999))))
    && p.attacks.every(a => a.name.trim() && (!a.damageType || damageTypes.includes(a.damageType))
      && (!a.stock || integer(a.remaining, 0, Number.MAX_SAFE_INTEGER))
      && integer(a.hit, -99, 99) && integer(a.range, 1, 9999)
      && integer(a.long, a.range, 9999) && prepareRoll({ formula: a.damage, critical: true }))
}

// The optional sources index stays on the device that owns the sheet.
export function fromSheet(c, translate = key => key, sources = {}) {
  c = { ...c, combat: null }
  // Apply armor disadvantage at roll time. Armor can change during setup.
  const { bonus, mode } = rollRules({ ...c, equipment: [] }, { kind: 'initiative' })
  const death = rollRules({ ...c, ordeal: 0, drained: false }, { kind: 'death' })
  const medicine = rollRules({ ...c, ordeal: 0 }, { kind: 'skill', skill: 'medicine', ability: 'wis' })
  const size = getSpecies(c.speciesId)?.size ?? ''
  const view = combatOptions(c)
  sources.counters = []
  sources.stocks = []
  const counters = tableCounters(c, view, translate, sources.counters)
  const action = view.options.find(o => o.id === 'attack')
  const attacks = []
  const stacks = new Map()
  const weapons = new Map()
  const monk = c.classes.find(cl => baseId(cl.classId) === 'monk')?.level ?? 0
  function strike({ bonus, formula, damageBonus: mod }) {
    return { hit: bonus, damage: String(formula ?? '') + (mod ? (mod > 0 ? '+' : '') + mod : '') }
  }
  function add(w, thrown = false) {
    const range = weaponRange(w, thrown)
    if (!range) return
    const request = attackInTurn(c, w, action, thrown, false)
    const { damage } = strike(request)
    if (!prepareRoll({ formula: damage, critical: true })) return
    const name = w ? w.name + (thrown ? ' · ' + translate('turn.throw') : '') : translate('turn.unarmed')
    const ammo = w?.supply
    const stock = w?.throwing
    // Alternative attacks tied to one item share an anonymous balance.
    if (stock && !stacks.has(w.sourceId)) {
      const key = 'throw/' + stacks.size
      stacks.set(w.sourceId, key)
      sources.stocks.push({ key, source: w.sourceId, standalone: !!stock.standalone, ref: stock.ref })
    }
    if (w && !weapons.has(w.sourceId)) weapons.set(w.sourceId, weapons.size)
    attacks.push({ name, hit: w?.hit ?? request.bonus, damage, range: range.normal, long: range.max,
      ...weaponConditions(request.rangedWeapon, request.heavy, view.traits),
      ...(!w && monk && { unarmed: { bare: strike(unarmedAttack(c, false)), armored: strike(unarmedAttack(c, true)) } }),
      ...(request.ability && !['str', 'dex'].includes(request.ability) && { physical: false }),
      damageType: w ? normalizeType(w.damageType) : 'bludgeoning', melee: !w || (!thrown && !!w.melee),
      ...(w && { light: !!w.light, pair: w.held.length > 1, weapon: weapons.get(w.sourceId),
        extra: w.extraDamage - w.damage, ability: w.mod, dc: 8 + w.mod + proficiencyBonus(totalLevel(c)),
        ...(w.masteryId && { mastery: baseId(w.masteryId) }) }),
      ...(ammo && { stock: ammo.ammo, remaining: ammo.remaining, consume: true }),
      ...(stock && { stock: stacks.get(w.sourceId), remaining: stock.remaining, consume: thrown }),
    })
  }
  for (let w of new Set([...action.weapons, ...view.weapons])) {
    if (w.drawThrow && view.profiles.find(row => row.sourceId === w.sourceId)?.weapon?.kind !== 'ranged') {
      w = { ...w, melee: true }
    }
    if (w.melee || !w.throwing) add(w)
    if (w.throwing) add(w, true)
  }
  add(null)
  const loadout = gearProfile(c, view, view.profiles.filter(w => weapons.has(w.sourceId))
    .map(w => ({ matches: w.matches, weapon: weapons.get(w.sourceId), crossbow: w.crossbow })), sources)
  const known = id => c.features.some(f => baseId(f.id) === id)
  const reactions = { sentinel: known('sentinel'), dodge: known('uncanny_dodge'), dex: abilityMod(c.abilities.dex),
    deflect: known('deflect_attacks') ? monk : 0, energy: known('deflect_energy'),
    quick: known('cunning_action') }
  const defenses = sheetDefenses(c)
  const effects = conditionTypes.filter(k => c.conditions.includes(k) && !defenses.conditionImmunities.includes(k))
    .map(key => ({ key }))
  return { ...blankCreature('hero'), ...powerProfile(c, view, sources), ...defenses, ...loadout, reactions, effects,
    poisonAdvantage: baseId(c.speciesId) === 'dwarf',
    name: c.name, sheetId: c.meta.id,
    size: /^(small|piccol)/i.test(size) ? 'small' : 'medium',
    ac: c.acMode === 'automatic' ? calculateCharacterArmorClass(c, loadout.armorProfile) : c.ac,
    maxHp: c.hp.max, hp: c.hp.current, temp: c.hp.temp,
    exhaustion: c.exhaustion, baseSpeed: c.speed, ordeal: c.ordeal ?? 0, drained: !!c.drained,
    medicine: medicine.bonus, deathSaves: saveSchema.safeParse(c.deathSaves).data ?? { successes: 0, failures: 0 },
    deathRoll: { mode: death.mode, bonus: death.bonus, survivor: death.survivor },
    speed: Math.max(0, c.speed - 5 * c.exhaustion), bonus, mode, attacks, counters, attacksPerTurn: view.attacksPerAction }
}

// Compact combat profiles adapted from SRD 5.2.1, pp. 261, 290, 312,
// 325–326, 343–344, 347, 364. See public/ATTRIBUTION.txt.
export function bestiary(t) {
  const label = id => t('encounter.presets.' + id)
  const attack = (key, hit, damage, range = 5, long = range) => ({ name: label(key), hit, damage, range, long,
    melee: range <= 10, damageType: key === 'scimitar' ? 'slashing' :
      ['slam', 'club'].includes(key) ? 'bludgeoning' : 'piercing' })
  const saves = {
    goblin: [-1, 2, 0, 0, -1, -1], bandit: [0, 1, 1, 0, 0, 0], skeleton: [0, 3, 2, -2, -1, -3],
    zombie: [1, -2, 3, -4, 0, -3], wolf: [2, 2, 1, -4, 1, -2], dire: [3, 2, 2, -4, 1, -2],
    ogre: [4, -1, 3, -3, -2, -2],
  }
  function profile(id, size, ac, hp, bonus, speed, attacks, note) {
    return { id, builtin: true, creature: { ...blankCreature(), name: label(id), size, ac, maxHp: hp,
      hp, bonus, speed, attacks, humanoid: id === 'bandit', undead: ['skeleton', 'zombie'].includes(id), athletics: saves[id][0],
      ...(id === 'goblin' && { reactions: { quick: true } }),
      ...(id === 'skeleton' && { vulnerabilities: ['bludgeoning'] }),
      ...(['skeleton', 'zombie'].includes(id) && { immunities: ['poison'], conditionImmunities: ['poisoned'] }),
      saves: Object.fromEntries(abilities.map((k, i) => [k, saves[id][i]])), notes: note ? label(note) : '' } }
  }
  return [
    profile('goblin', 'small', 15, 10, 2, 30, [
      attack('scimitar', 4, '1d6+2'), attack('bow', 4, '1d6+2', 80, 320),
    ], 'goblinNote'),
    profile('bandit', 'medium', 12, 11, 1, 30, [
      attack('scimitar', 3, '1d6+1'), attack('crossbow', 3, '1d8+1', 80, 320),
    ]),
    profile('skeleton', 'medium', 14, 13, 3, 30, [
      attack('sword', 5, '1d6+3'), attack('bow', 5, '1d6+3', 80, 320),
    ], 'skeletonNote'),
    profile('zombie', 'medium', 8, 15, -2, 20, [attack('slam', 3, '1d8+1')], 'zombieNote'),
    profile('wolf', 'medium', 12, 11, 2, 40, [attack('bite', 4, '1d6+2')], 'wolfNote'),
    profile('dire', 'large', 14, 22, 2, 50, [attack('bite', 5, '1d10+3')], 'direNote'),
    profile('ogre', 'large', 11, 68, -1, 40, [
      attack('club', 6, '2d8+4'), attack('javelin', 6, '2d6+4', 30, 120),
    ]),
  ]
}
