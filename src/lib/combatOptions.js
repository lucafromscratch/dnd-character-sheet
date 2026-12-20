import { attackMastery, attackWeapon } from './attackDetails.js'
import { baseId } from './data/sourceIndex.js'
import { customReference } from './catalogChoices.js'
import { abilityMod, getAttackBonus, getDamageBonus } from './dndCalc.js'
import { getAttacksPerAttackAction, getCharacterResourcePools, getSpent } from './resources.js'
import { armorRecord } from './sheetEntries.js'
import { getSpellSlotTotals } from './spellcasting.js'
import { movement } from './combatState.js'

export const superiority = 'battle_master__combat_superiority'
const incapacitating = ['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious']

// Rules are attached to grants, not a single class or subclass on the sheet.
// Other special actions can be added here without changing the turn controls.
const classActions = [
  ['rage', 'bonus', true], ['bardic_inspiration', 'bonus', true],
  ['countercharm', 'reaction'], ['channel_divinity_cleric', 'action', true],
  ['wild_shape', 'bonus', true], ['innate_sorcery', 'bonus', true],
  ['uncanny_dodge', 'reaction'], ['deflect_attacks', 'reaction'], ['slow_fall', 'reaction'],
  ['martial_arts', 'bonus'], ['lay_on_hands', 'bonus', true],
]

function attackChoices(c, styles) {
  const hasStyle = styles.has('two_weapon_fighting')
  return c.attacks.map(a => {
    const weapon = attackWeapon(a)
    const mastery = attackMastery(a, c)
    const damage = getDamageBonus(a, c)
    return {
      id: a.id, name: a.name, dice: a.damageDice, hit: getAttackBonus(a, c), damage,
      reference: a.weaponId ? { type: 'weapon', id: a.weaponId } : a.customRef && customReference('weapons', a.customRef),
      extraDamage: damage - (hasStyle ? 0 : Math.max(0, abilityMod(c.abilities[a.ability] ?? 10))),
      melee: weapon?.kind !== 'ranged',
      light: weapon ? weapon.properties.some(p => p.id === 'light') : /\b(leggera|light)\b/i.test(a.properties),
      nick: mastery?.active && baseId(mastery.id) === 'nick',
      mastery: mastery?.active ? mastery.name : '',
    }
  })
}

function combatSpells(c, pools) {
  const { slots, pact } = getSpellSlotTotals(c.classes)
  const choices = slots.map((total, i) => ({ key: String(i + 1), level: i + 1, total }))
  if (pact) choices.push({ key: 'pact', level: pact.level, total: pact.count })
  const available = choices.filter(s => s.total > (c.spellcasting.slots[s.key]?.used ?? 0))
  const options = []
  for (const spell of c.spellcasting.spells) {
    const id = baseId(spell.catalogId)
    if ((spell.level && !spell.prepared) || id === 'speak_with_animals') continue
    const time = String(spell.castingTime ?? '').trim().toLowerCase().replace(/^1\s+/, '')
    const group = /^(azione bonus|bonus action)/.test(time) ? 'bonus'
      : /^(reazione|reaction)/.test(time) ? 'reaction'
      : /^(azione|action)\b/.test(time) ? 'action' : ''
    if (!group) continue
    const pool = id === 'hunters_mark' && pools.favored_enemy?.remaining ? 'favored_enemy' : null
    const payments = spell.level ? available.filter(slot => slot.level >= spell.level) : []
    if (spell.level && pool) payments.unshift({ key: 'free', pool })
    if (!spell.level) payments.push({ key: 'cantrip' })
    // Outside our turn, consecutive reactions could occur on different turns.
    const ways = payments.filter(p => !p.level || !c.combat.slotUsed || c.combat.waiting)
    options.push({ id: 'spell/' + spell.id, group, name: spell.name, spell, ways,
      reason: !ways.length ? 'noSlot' : '', magic: group === 'action' })
  }
  return options
}

export function combatOptions(c) {
  const t = c.combat
  const move = movement(c)
  const pools = Object.fromEntries(getCharacterResourcePools(c).map(p =>
    [p.id, { ...p, remaining: Math.max(0, p.total - getSpent(c, p.id)) }]))
  const features = new Map(c.features.filter(f => !f.custom && !f.customFeat).map(f => [baseId(f.id), f]))
  const known = id => features.has(id)
  const choices = new Set(Object.values(c.featureChoices).flat().filter(id => typeof id === 'string').map(baseId))
  const weapons = attackChoices(c, choices)
  const dice = pools[superiority]
  const fighter = c.classes.find(cl => cl.classId === 'fighter')?.level ?? 0
  const disabled = c.hp.current <= 0 || incapacitating.some(id => c.conditions.includes(id))
  const attacksPerAction = getAttacksPerAttackAction(c)
  const rows = []
  const add = (id, group, extra = {}) => {
    const feature = features.get(id)
    const reference = feature && { type: 'classFeature', id: feature.id }
    rows.push({ id, group, reference, ...extra })
  }
  add('attack', 'action', { weapons, cost: t.attacks ? 'attack' : 'action' })
  if (!t.extra && t.light.length) {
    const eligible = weapons.filter(w => w.light && t.light.some(id => id !== w.id))
    const nick = eligible.filter(w => w.nick || t.light.some(id => id !== w.id && weapons.find(a => a.id === id)?.nick))
    if (nick.length) add('nick', 'action', { weapons: nick, cost: 'free' })
    if (eligible.length) add('light', 'bonus', { weapons: eligible })
  }
  for (const id of ['dash', 'disengage', 'dodge']) add(id, 'action')
  add('ready', 'action', { reason: t.reaction ? 'noReaction' : t.ready ? 'alreadyReady' : '' })
  for (const id of ['help', 'hide', 'use', 'other']) add(id, 'action')
  if (known('second_wind')) add('second_wind', 'bonus', { pool: 'second_wind', die: 10, level: fighter,
    reason: c.hp.current >= c.hp.max && !known('tactical_shift') ? 'full' : '' })
  if (known('action_surge')) add('action_surge', 'special', { pool: 'action_surge', reason: t.surge ? 'spent' : '' })
  if (known('tactical_mind')) add('tactical_mind', 'special', { pool: 'second_wind', die: 10, offTurn: true })
  if (known('cunning_action') || known('monks_focus')) {
    add('quickDash', 'bonus')
    add('quickDisengage', 'bonus')
    if (known('cunning_action')) add('quickHide', 'bonus')
  }
  if (known('monks_focus')) add('flurry', 'bonus', { pool: 'monks_focus' })
  if (known('steady_aim')) add('steady_aim', 'bonus', { name: features.get('steady_aim').name, reason: t.spent ? 'moved' : '' })
  for (const [id, group, limited] of classActions) {
    if (known(id)) add(id, group, { name: features.get(id).name, pool: limited ? id : null,
      magic: id === 'channel_divinity_cleric' })
  }
  if (dice) {
    const die = Number(dice.die.slice(1))
    const maneuver = { pool: superiority, die }
    if (choices.has('bait_and_switch')) add('swap', 'special', { ...maneuver, reference: { type: 'rule', id: 'bait_and_switch' },
      reason: move.remaining < 5 ? 'noMove' : '' })
    if (choices.has('sweeping_attack')) add('sweep', 'special', { ...maneuver, reference: { type: 'rule', id: 'sweeping_attack' },
      reason: t.canSweep ? '' : 'needsHit', offTurn: true })
    if (choices.has('riposte')) add('riposte', 'reaction', { ...maneuver, reference: { type: 'rule', id: 'riposte' } })
  }
  if (t.ready) add('release', 'reaction')
  const sentinel = known('sentinel')
  add('opportunity', 'reaction', { sentinel })
  if (sentinel) add('guardian', 'reaction', { sentinel, reference: { type: 'feat', id: features.get('sentinel').id } })
  if (choices.has('protection')) {
    const shield = c.equipment.some(item => item.equipped && armorRecord(item)?.category === 'shields')
    add('protection', 'reaction', { reason: shield ? '' : 'noShield', reference: { type: 'feat', id: 'protection' } })
  }
  for (const f of c.features) {
    if (f.customFeat && ['action', 'bonus', 'reaction'].includes(f.benefits?.combat)) {
      add('custom/' + f.id, f.benefits.combat, { name: f.name, pool: f.benefits.uses ? f.id : null,
        reference: customReference('feats', f.customRef ?? f) })
    }
  }
  rows.push(...combatSpells(c, pools))
  add('otherReaction', 'reaction')

  const actions = Number(!t.action) + Number(t.surge && !t.surgeUsed)
  for (const row of rows) {
    row.cost ??= row.group === 'special' ? 'free' : row.group
    const pool = pools[row.pool]
    if (row.pool && !pool?.remaining) row.reason = 'depleted'
    if (row.cost === 'action' && !actions) row.reason = 'spent'
    if (row.magic && t.action) row.reason = 'noMagic'
    if (row.cost === 'bonus' && t.bonus || row.cost === 'reaction' && t.reaction) row.reason = 'spent'
    if (t.waiting && row.group !== 'reaction' && !row.offTurn) row.reason = 'waiting'
    if (disabled) row.reason = 'incapacitated'
  }
  return { options: rows, move, pools, actions, attacksPerAction, disabled }
}
