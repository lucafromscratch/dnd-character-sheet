import { abilityMod, getSavingThrowMod, getSkillMod, getSpellAttackBonus, getSpellSaveDC, getSpellcastingAbility,
  proficiencyBonus, totalLevel } from './dndCalc.js'
import { requiresConcentration } from './concentration.js'
import { distanceTextToFeet } from './distance.js'
import { baseId } from './data/sourceIndex.js'
import { getRecord } from './dataAccess.js'
import { superiority } from './combatTechniques.js'
import { abilities } from './tableEffects.js'
import { damageTypes, physical, spellDamage } from './tableDamage.js'
import { revivals } from './tableRevival.js'

// Mechanical profiles for the active catalog. Never infer damage, saves or
// permission to apply an effect by parsing the prose of an imported spell.
const attack = (dice, effect, up = 0) => ({ attack: true, dice, effect, up })
const save = (ability, dice, half = true, up = 1) => ({ save: ability, dice, half, up })
const burst = (radius, data) => ({ shape: 'burst', radius, ...data })
const chosen = (count, data) => ({ shape: 'chosen', count, ...data })
export const spellRules = {
  ...Object.fromEntries(Object.keys(revivals).map(key => [key, { revive: key, shape: 'one', range: 5 }])),
  shield: { shape: 'self', reaction: true }, counterspell: { reaction: true },
  hellish_rebuke: { ...save('dex', '2d10'), reaction: true },
  resistance: { effect: 'resistance', types: damageTypes.filter(t => !['force', 'psychic'].includes(t)) },
  stoneskin: { effect: 'stoneskin', resists: physical },
  protection_from_energy: { effect: 'energyWard', types: ['acid', 'cold', 'fire', 'lightning', 'thunder'] },
  protection_from_poison: { effect: 'poisonWard', resists: ['poison'] },
  fire_bolt: attack('1d10'), ray_of_frost: attack('1d8', 'frost'), poison_spray: attack('1d12'),
  chill_touch: { ...attack('1d10', 'chill'), end: 'nextEnd' }, shocking_grasp: attack('1d8', 'noOpportunity'),
  starry_wisp: attack('1d8', 'glow'), sorcerous_burst: { ...attack('1d8'), manual: true,
    types: ['acid', 'cold', 'fire', 'lightning', 'poison', 'psychic', 'thunder'] },
  eldritch_blast: { ...attack('1d10'), shape: 'rays', count: 1 },
  sacred_flame: save('dex', '1d8', false), acid_splash: burst(5, save('dex', '1d6', false)),
  vicious_mockery: { ...save('wis', '1d6', false), effect: 'sap', end: 'targetEnd' },
  guiding_bolt: { ...attack('4d6', 'guided', 1), end: 'nextEnd' },
  ray_of_sickness: { ...attack('2d8', 'poisoned', 1), end: 'nextEnd' },
  inflict_wounds: save('con', '2d10'),
  magic_missile: { shape: 'rays', dice: '1d4+1', count: 3, more: 1 },
  scorching_ray: { ...attack('2d6'), shape: 'rays', count: 3, more: 1 },
  burning_hands: { shape: 'cone', radius: 15, ...save('dex', '3d6') },
  thunderwave: { shape: 'wave', radius: 15, push: 10, ...save('con', '2d8') },
  shatter: burst(10, save('con', '3d8')), fireball: burst(20, save('dex', '8d6')),
  lightning_bolt: { shape: 'line', radius: 100, ...save('dex', '8d6') },
  cone_of_cold: { shape: 'cone', radius: 60, ...save('con', '8d8') },
  blight: save('con', '8d8'), disintegrate: save('dex', '10d6+40', false, 3),
  circle_of_death: burst(60, save('con', '8d8', true, 2)),
  flame_strike: burst(10, { ...save('dex', '10d6', true, 2), split: true }),
  finger_of_death: { ...save('con', '7d8+30', true, 0), manual: true },
  mind_spike: { ...save('wis', '3d8'), manual: true },
  dissonant_whispers: { ...save('wis', '3d6'), manual: true },
  spare_the_dying: { stabilize: true, shape: 'one' },
  cure_wounds: { heal: true, addMod: true, dice: '2d8', up: 2 },
  healing_word: { heal: true, addMod: true, dice: '2d4', up: 2 },
  mass_healing_word: chosen(6, { heal: true, addMod: true, dice: '2d4', up: 1 }),
  mass_cure_wounds: chosen(6, { heal: true, addMod: true, dice: '5d8', up: 1, radius: 30, centered: true }),
  heal: { heal: true, dice: '70', flat: 10, remove: ['blinded', 'deafened', 'poisoned'] },
  power_word_heal: { heal: true, full: true, remove: ['charmed', 'poisoned', 'paralyzed', 'frightened', 'stunned'], manual: true },
  false_life: { shape: 'self', temp: true, dice: '2d4+4', flat: 5 },
  misty_step: { shape: 'teleport', range: 30 },
  bless: chosen(3, { effect: 'bless', more: 1 }), bane: chosen(3, { save: 'cha', effect: 'bane', more: 1 }),
  shield_of_faith: { effect: 'shielded' }, longstrider: chosen(1, { effect: 'swift', more: 1 }),
  hold_person: chosen(1, { save: 'wis', effect: 'paralyzed', repeat: true, more: 1, humanoid: true }),
  hold_monster: chosen(1, { save: 'wis', effect: 'paralyzed', repeat: true, more: 1 }),
  faerie_fire: { shape: 'cube', radius: 20, effect: 'lit', save: 'dex' },
  entangle: { shape: 'cube', radius: 20, zone: 'entangle', effect: 'restrained', save: 'str', excludeSelf: true },
  grease: { shape: 'cube', radius: 10, zone: 'grease', effect: 'prone', save: 'dex' },
  spike_growth: burst(20, { zone: 'spikes' }),
  fog_cloud: burst(20, { zone: 'fog', expand: 20, manual: true }),
  darkness: burst(15, { zone: 'darkness', manual: true }),
  silence: burst(20, { zone: 'silence', manual: true }),
}

export function spellRule(spell, level = spell.level) {
  const base = spell.custom ?? (Object.hasOwn(spellRules, spell.key) ? spellRules[spell.key] : null)
  const rule = { shape: spell.range ? 'one' : 'self', range: spell.range, damageType: spellDamage[spell.key] ?? '',
    ...(base ?? { manual: true }) }
  const up = Math.max(0, level - spell.level)
  const tier = spell.level || spell.custom ? 1 : spell.tier ?? 1
  if (rule.stabilize) rule.range = (spell.range || 15) * 2 ** (tier - 1)
  if (['chosen', 'rays'].includes(rule.shape)) rule.count = rule.count * tier + up * (rule.more ?? 0)
  else delete rule.count
  if (rule.expand) rule.radius += rule.expand * up
  if (rule.dice) {
    const n = rule.shape === 'rays' ? 1 : tier
    const bonus = (rule.addMod ? spell.mod : 0) + up * (rule.flat ?? 0)
    rule.dice = rule.dice.replace(/^(\d+)d/, (_, count) => (Number(count) * n + (rule.up ?? 0) * up) + 'd')
    if (bonus) rule.dice += (bonus > 0 ? '+' : '') + bonus
  }
  return rule
}

export function spellProfile(spell, cost, c) {
  const key = baseId(spell.catalogId ?? spell.id)
  const catalog = getRecord('spells', spell.catalogId ?? spell.id)
  const source = catalog ?? spell
  const range = distanceTextToFeet(source.range).toLowerCase()
  const level = totalLevel(c)
  const ability = spell.ability || getSpellcastingAbility(c)
  const mod = abilityMod(c.abilities[ability] ?? 10)
  const bonus = proficiencyBonus(level) + mod
  const alternate = spell.ability && spell.ability !== c.spellcasting.ability
  const duration = String(source.duration ?? '')
  const rounds = /ora|ore\b|hour/i.test(duration) ? 600 : /10 min/i.test(duration) ? 100 : /min/i.test(duration) ? 10 : 1
  return { name: spell.name || source.name, key: catalog && Object.hasOwn(spellRules, key) ? key : '',
    level: source.level, cost, mod, tier: 1 + [5, 11, 17].filter(n => level >= n).length,
    hit: alternate ? bonus : getSpellAttackBonus(c) ?? bonus, dc: alternate ? 8 + bonus : getSpellSaveDC(c) ?? 8 + bonus,
    range: /contatto|touch/.test(range) ? 5 : Number(range.match(/(\d+)\s*ft/)?.[1] ?? 0),
    components: !!source.components, focus: requiresConcentration(source), rounds }
}

export function powerProfile(c, view, sources) {
  const spells = view.options.filter(o => o.spell).map(o => {
    const spell = spellProfile(o.spell, o.group, c)
    const free = o.ways.find(w => w.pool)
    const index = free && sources.counters.findIndex(row => row.key === free.pool)
    if (index >= 0) spell.free = index
    return spell
  })
  const saves = Object.fromEntries(abilities.map(key => [key, getSavingThrowMod(key, c)]))
  for (const entry of c.spellcasting.spells) {
    const key = baseId(entry.catalogId ?? entry.id)
    if (entry.prepared && Object.hasOwn(revivals, key) && !spells.some(spell => spell.key === key)) {
      const spell = spellProfile(entry, 'action', c)
      if (spell.key) spells.push(spell)
    }
  }
  const index = sources.counters.findIndex(row => baseId(row.key) === superiority)
  const moves = view.options.filter(o => o.pool === superiority).map(o => ({
    id: o.id, name: o.name || getRecord('maneuvers', o.reference.id)?.name || o.id, group: o.group,
  }))
  const dc = 8 + proficiencyBonus(totalLevel(c)) + abilityMod(Math.max(c.abilities.str, c.abilities.dex))
  const training = index >= 0 && moves.length ? { index, dc, moves, die: Number(view.pools[superiority].die.slice(1)),
    relentless: view.options.some(o => o.pool === superiority && o.relentless),
    level: c.classes.find(cl => baseId(cl.classId) === 'fighter')?.level ?? 1 } : null
  return { saves, spells, training, athletics: getSkillMod('athletics', 'str', c),
    tactical: c.features.some(f => baseId(f.id) === 'tactical_master') }
}
