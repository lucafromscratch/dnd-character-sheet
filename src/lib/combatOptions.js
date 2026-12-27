import { combatEquipment, attackChoices, addItemOptions } from './combatEquipment.js'
import { addMasteries, addManeuvers, superiority } from './combatTechniques.js'
import { baseId } from './data/sourceIndex.js'
import { customReference } from './catalogChoices.js'
import { getAttacksPerAttackAction, getCharacterResourcePools, getSpent } from './resources.js'
import { getSpellSlotTotals } from './spellcasting.js'
import { movement, newTurn, incapacitating } from './combatState.js'
import { addHandOptions } from './combatHands.js'
import { rollGrants, weaponTraits } from './rollGrants.js'

export { superiority }

// Rules are attached to grants, not a single class or subclass on the sheet.
// Other special actions can be added here without changing the turn controls.
const classActions = [
  ['rage', 'bonus', true], ['bardic_inspiration', 'bonus', true],
  ['countercharm', 'reaction'], ['channel_divinity_cleric', 'action', true],
  ['wild_shape', 'bonus', true], ['innate_sorcery', 'bonus', true],
  ['uncanny_dodge', 'reaction'], ['deflect_attacks', 'reaction'], ['slow_fall', 'reaction'],
  ['martial_arts', 'bonus'], ['lay_on_hands', 'bonus', true],
]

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
  // Preview the same options before combat without persisting a turn.
  const preview = !c.combat
  if (preview) c = { ...c, combat: newTurn() }
  const t = c.combat
  const move = movement(c)
  const pools = Object.fromEntries(getCharacterResourcePools(c).map(p =>
    [p.id, { ...p, remaining: Math.max(0, p.total - getSpent(c, p.id)) }]))
  const features = new Map(c.features.filter(f => !f.custom && !f.customFeat).map(f => [baseId(f.id), f]))
  const known = id => features.has(id)
  const grants = rollGrants(c)
  const traits = weaponTraits(c, grants)
  const equipment = combatEquipment(c, traits)
  const weapons = attackChoices(c, equipment, traits)
  // Keep the last shot available to its mastery even after using the last arrow.
  const usable = weapons.filter(w => (w.held.length || w.drawThrow) && !w.blocked && w.qty > 0 && w.supply?.remaining !== 0)
  const melee = usable.filter(w => w.melee)
  const dice = pools[superiority]
  const fighter = c.classes.find(cl => baseId(cl.classId) === 'fighter')?.level ?? 0
  const disabled = c.hp.current <= 0 || incapacitating.some(id => c.conditions.includes(id))
  const attacksPerAction = getAttacksPerAttackAction(c)
  const attackCount = t.attacks || attacksPerAction
  const rows = []
  const add = (id, group, extra = {}) => {
    const feature = features.get(id)
    const reference = feature && { type: 'classFeature', id: feature.id }
    rows.push({ id, group, reference, ...extra })
  }
  addMasteries(c, add, weapons.filter(w => t.strike?.thrown || (w.held.length && !w.blocked)), known('tactical_master'))
  const loaded = w => !w.loading || (w.crossbow && traits.expert) ||
    !t.attacks || t.fired.filter(id => id === w.sourceId).length < w.qty
  add('attack', 'action', {
    weapons: usable.filter(loaded), reloading: usable.filter(w => !loaded(w)).map(w => w.name),
    empty: weapons.filter(w => w.held.length && (w.blocked || w.supply?.remaining === 0)),
    unarmed: true, usesAttack: true, allowThrow: true,
  })
  if (!t.extra && t.light.length) {
    const previous = weapons.filter(w => w.light && t.light.includes(w.id))
    // Picking the only dagger back up doesn't turn it into a second Light weapon.
    const different = (w, other) => other.sourceId !== w.sourceId || w.held.length > 1 || other.lightStillOut
    const eligible = usable.filter(w => w.light && previous.some(other => different(w, other)))
    const nickSources = previous.filter(w => w.nick && t.nickSources.includes(w.id))
    const nick = eligible.filter(w => loaded(w) && (w.nick || nickSources.some(other => different(w, other))))
    if (nick.length) add('nick', 'followUp', { weapons: nick, cost: 'free', allowThrow: true })
    if (eligible.length) add('light', 'bonus', { weapons: eligible, allowThrow: true })
  }
  const ground = addHandOptions(c, equipment, add, preview, move)
  if (!t.interactionUsed) add('interact', 'special')
  addItemOptions(equipment.items, add)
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
    const reason = id === 'rage' && equipment.armor?.category === 'heavy' ? 'heavyArmor'
      : id === 'martial_arts' && (equipment.armor || equipment.shield) ? 'unarmored' : ''
    if (known(id)) add(id, group, { name: features.get(id).name, pool: limited ? id : null,
      magic: id === 'channel_divinity_cleric', reason })
  }
  addManeuvers(c, add, dice, move, melee, known('battle_master__relentless'))
  if (t.ready) add('release', 'reaction')
  const sentinel = known('sentinel')
  const opportunity = { sentinel, weapons: melee, unarmed: true }
  add('opportunity', 'reaction', opportunity)
  if (sentinel) add('guardian', 'reaction', { ...opportunity, reference: { type: 'feat', id: features.get('sentinel').id } })
  if (grants.has('protection')) {
    add('protection', 'reaction', { reason: equipment.shield ? '' : 'noShield', reference: { type: 'feat', id: 'protection' } })
  }
  for (const f of c.features) {
    if (f.customFeat && ['action', 'bonus', 'reaction'].includes(f.benefits?.combat)) {
      add('custom/' + f.id, f.benefits.combat, { name: f.name, pool: f.benefits.uses ? f.id : null,
        reference: customReference('feats', f.customRef ?? f) })
    }
  }
  rows.push(...combatSpells(c, pools))
  if (!rows.some(row => row.group === 'bonus')) add('otherBonus', 'bonus')
  add('otherReaction', 'reaction')

  const actions = Number(!t.action) + Number(t.surge && !t.surgeUsed)
  for (const row of rows) {
    if (row.usesAttack) row.cost = t.attacks ? 'attack' : 'action'
    row.cost ??= ['special', 'followUp'].includes(row.group) ? 'free' : row.group
    const pool = pools[row.pool]
    if (row.pool && !pool?.remaining && !row.relentless) row.reason = 'depleted'
    if (row.cost === 'action' && !actions) row.reason = 'spent'
    if (row.magic && t.action) row.reason = 'noMagic'
    if (row.cost === 'bonus' && t.bonus || row.cost === 'reaction' && t.reaction) row.reason = 'spent'
    if (t.waiting && row.group !== 'reaction' && !row.offTurn) row.reason = 'waiting'
    if (c.drained && row.spell) row.reason = 'drained'
    if (disabled && row.timing !== 'setup') row.reason = 'incapacitated'
  }
  return { options: rows, equipment: equipment.items, profiles: equipment.ready, weapons, hands: equipment.hands, ground, move, pools,
    actions, attacksPerAction, attackCount, disabled, traits }
}
