import { baseId } from './data/sourceIndex.js'
import { getSpecies, getClass, getSubclass, getClassLevelValue, getWeapon } from './dataAccess.js'
import { abilityMod, getSkillMod, getSkillProfLevel, getSavingThrowMod, getInitiative,
  getSpellAttackBonus, getDamageBonus, getAttackBonus, proficiencyBonus, totalLevel } from './dndCalc.js'
import { characterLabel } from './characterCatalog.js'
import { armorTraining } from './armorClass.js'
import { armorRecord } from './sheetEntries.js'
import { incapacitating, movement } from './combatState.js'
import { attackWeapon } from './attackDetails.js'
import { getCharacterResourcePools } from './resources.js'
import { parseDice } from './dice.js'

// The target isn't part of the player's saved conditions. Only ask about
// target states that can affect this attack, and discard them with the roll.
export const targetConditions = ['blinded', 'invisible', 'paralyzed', 'petrified', 'prone', 'restrained', 'stunned', 'unconscious']

const ids = list => (list ?? []).filter(id => typeof id === 'string').map(baseId)

// Resolve grants by ID, including source-qualified and older partial sheets.
// Never infer a rule from the name or description of a personal feature.
function grants(c) {
  const known = new Map()
  const add = id => {
    if (typeof id === 'string') known.set(baseId(id), characterLabel(c, 'feature', id))
  }
  for (const trait of getSpecies(c.speciesId)?.traits ?? []) add(trait.id ?? trait)
  for (const cl of c.classes) {
    for (const record of [getClass(cl.classId), getSubclass(cl.subclassId)]) {
      for (const row of record?.levels ?? []) if (row.level <= cl.level) row.features?.forEach(add)
    }
  }
  for (const f of c.features) {
    if (f.custom || f.customFeat || typeof f.id !== 'string') continue
    known.set(baseId(f.id), f.name || characterLabel(c, 'feature', f.id))
  }
  for (const selection of Object.values(c.featureChoices)) {
    if (Array.isArray(selection)) ids(selection).forEach(add)
  }
  return known
}

export function weaponRequest(attack, damage = false) {
  const record = attackWeapon(attack) ?? getWeapon(attack.baseWeaponId)
  const props = record?.properties ?? []
  return {
    kind: damage ? 'damage' : 'attack', ability: attack.ability, name: attack.name,
    attack, formula: attack.damageDice, type: attack.damageType,
    ranged: record?.kind === 'ranged', rangedWeapon: record?.kind === 'ranged',
    crossbow: baseId(record?.id)?.endsWith('_crossbow'), heavy: props.some(p => p.id === 'heavy'),
    versatile: props.find(p => p.id === 'versatile')?.detail ?? attack.properties?.match(/versatile\s*\((\d+d\d+)\)/i)?.[1],
  }
}

export function unarmedAttack(c, armored) {
  const monk = !armored && c.classes.find(cl => baseId(cl.classId) === 'monk')
  const ability = monk && c.abilities.dex > c.abilities.str ? 'dex' : 'str'
  const mod = abilityMod(c.abilities[ability])
  return { kind: 'attack', ability, bonus: mod + proficiencyBonus(totalLevel(c)), damageBonus: mod,
    formula: monk && getClassLevelValue(monk.classId, monk.level, 'martialArts') || '1' }
}

export function attackInTurn(c, weapon, { id, mastery }, thrown, twoHands) {
  if (!weapon) return unarmedAttack(c, c.equipment.some(item => item.equipped && item.qty !== 0 && armorRecord(item)))
  const bonus = mastery === 'cleave' ? weapon.cleaveDamage : ['light', 'nick'].includes(id) ? weapon.extraDamage : weapon.damage
  return {
    ...weaponRequest(weapon.profile), name: weapon.name, bonus: weapon.hit, ranged: !!thrown || !weapon.melee,
    formula: twoHands ? weapon.versatile : weapon.dice, versatile: null,
    damageBonus: bonus + (thrown ? weapon.throwing.bonus : 0),
  }
}

export function spellAttack(c, spell) {
  const ability = spell?.ability || c.spellcasting.ability
  const alternate = ability && ability !== c.spellcasting.ability
  const bonus = alternate ? abilityMod(c.abilities[ability]) + proficiencyBonus(totalLevel(c)) : getSpellAttackBonus(c)
  return bonus == null ? null : { kind: 'spellAttack', name: spell?.name, ability, bonus,
    manual: !alternate && c.spellcasting.manualStats?.attackBonus != null }
}

function rollBonus(c, request) {
  const { kind, ability, skill, attack, bonus } = request
  switch (kind) {
    case 'ability': return abilityMod(c.abilities[ability])
    case 'save': return getSavingThrowMod(ability, c)
    case 'skill': return getSkillMod(skill, ability, c)
    case 'initiative': return getInitiative(c)
    case 'attack': return bonus ?? getAttackBonus(attack, c)
    case 'spellAttack': return bonus ?? getSpellAttackBonus(c) ?? 0
    case 'damage': return request.damageBonus ?? (attack ? getDamageBonus(attack, c) : 0)
    default: return 0
  }
}

// The sheet remains authoritative for totals. In particular a manually
// entered total replaces both ability and proficiency, even when it is zero.
export function bonusParts(c, request, base) {
  const { kind, skill, attack } = request
  const ability = kind === 'initiative' ? 'dex' : request.ability
  const manual = request.manual || (skill && c.skillOverrides[skill]?.mode === 'bonus') ||
    (kind === 'initiative' && !c.initiativeAddDex)
  if (manual) return [{ label: 'abilities.manualValue', value: base }]
  if (!ability || kind === 'damage') return base ? [{ label: 'abilities.modifier', value: base }] : []
  const mod = abilityMod(c.abilities[ability])
  const parts = [{ name: characterLabel(c, 'abilities', ability), value: mod }]
  const prof = kind === 'skill' ? getSkillProfLevel(skill, c) :
    Number((kind === 'save' && !!c.savingThrowProfs[ability]) || (kind === 'attack' && (!attack || attack.proficient)) || kind === 'spellAttack')
  const proficiency = prof * proficiencyBonus(totalLevel(c))
  if (proficiency) parts.push({ label: prof === 2 ? 'abilities.expertise' : 'header.proficiencyBonus', value: proficiency })
  const other = base - mod - proficiency
  if (other) parts.push({ label: 'dice.bonus', value: other })
  return parts
}

// Effects with a question depend on the target, trigger or an ongoing effect
// that the sheet cannot determine. Their answers live for one roll only.
export function rollRules(c, request, answers = {}) {
  const { kind, skill } = request
  const initiative = kind === 'initiative'
  const check = initiative || kind === 'ability' || kind === 'skill'
  const death = kind === 'death'
  const save = kind === 'save'
  const attack = kind === 'attack' || kind === 'spellAttack'
  const ability = initiative ? 'dex' : kind === 'spellAttack' ? request.ability || c.spellcasting.ability : request.ability
  const physical = ability === 'str' || ability === 'dex'
  const effects = []
  const test = check || save || attack || death
  const base = Number(rollBonus(c, request))
  if (!test) return { test, effects, base, bonus: base, mode: 'normal' }

  const features = grants(c)
  const active = new Set(ids(c.conditions))
  const disabled = incapacitating.some(id => active.has(id)) || c.hp.current <= 0
  const armor = c.equipment.filter(item => item.equipped && (item.qty ?? 1) > 0).map(armorRecord).filter(Boolean)
  const has = id => features.has(id)
  const effect = (type, name, question = '', amount = 0, suggested = false) => {
    const enabled = !question || (answers[question] ?? suggested)
    effects.push({ type, name, question, amount, enabled })
  }
  const feature = (id, question, type = 'advantage', amount = 0, suggested) => {
    if (has(id)) effect(type, features.get(id), question, amount, suggested)
  }
  const condition = (id, type = 'disadvantage', question) => {
    if (active.has(id)) effect(type, characterLabel(c, 'conditions', id), question)
  }
  const inTurn = id => c.combat?.log.some(row => row.id === id)
  const protectedAura = !disabled && has('aura_of_protection')
  const poisonImmune = active.has('petrified') || has('circle_of_the_land__natures_ward')

  if (c.exhaustion > 0) effect('bonus', 'combat.exhaustion', '', -2 * c.exhaustion)
  if (c.ordeal > 0) effect('bonus', 'returning.ordeal', '', -c.ordeal)
  if (c.drained) effect('disadvantage', 'returning.drained')
  const trainedArmor = physical && armor.length && armorTraining(c.classes, c.armorProficiencies)
  for (const item of armor) {
    if (physical && item.category !== 'shields' && item.category && !trainedArmor.includes(item.category))
      effect('disadvantage', 'dice.untrained')
    if (skill === 'stealth' && item.stealthDisadvantage) effect('disadvantage', item.name || 'dice.armor')
  }
  if (check || attack) {
    if (!poisonImmune) condition('poisoned')
    if (!(protectedAura && has('aura_of_courage'))) condition('frightened', 'disadvantage', 'fearVisible')
  }
  if (check && !initiative) {
    condition('blinded', 'fail', 'needsVision')
    condition('deafened', 'fail', 'needsHearing')
    feature('goliath__powerful_build', 'avoidGrapple')
    if (ability === 'str' && totalLevel(c) >= 5) feature('goliath__large_form', 'large')
    if (ability === 'cha') feature('oath_of_glory__living_legend', 'legend')
  }
  if (skill) {
    const trained = getSkillProfLevel(skill, c)
    if (!trained && c.skillOverrides[skill]?.mode !== 'bonus') {
      feature('jack_of_all_trades', '', 'bonus', Math.floor(proficiencyBonus(totalLevel(c)) / 2))
    }
    if (trained) feature('reliable_talent', '', 'minimum', 10)
    if (skill === 'athletics' && ability === 'str') feature('champion__remarkable_athlete')
    if (['athletics', 'acrobatics'].includes(skill)) feature('oath_of_glory__peerless_athlete', 'athlete')
    if (skill === 'stealth') feature('skulker', 'hiding')
    if (['deception', 'performance'].includes(skill)) feature('actor', 'impersonate')
    if (skill === 'performance' && !armor.length) feature('college_of_dance__dazzling_footwork', 'dance')
  }
  if (initiative) {
    condition('invisible', 'advantage')
    for (const id of incapacitating) condition(id)
    feature('champion__remarkable_athlete')
    feature('feral_instinct')
    feature('assassin__assassinate')
    effect('disadvantage', 'dice.surprise', 'surprised')
    if (c.initiativeAddDex && c.abilities.wis >= 12) feature('gloom_stalker__dread_ambusher', '', 'bonus', abilityMod(c.abilities.wis))
  }
  if ((check || save) && ability === 'str' && !disabled && !armor.some(a => a.category === 'heavy')) {
    feature('rage', 'rage', 'advantage', 0, inTurn('rage'))
  }
  if (save) {
    if (physical) for (const id of ['paralyzed', 'petrified', 'unconscious', 'stunned']) condition(id, 'fail')
    if (ability === 'dex') {
      condition('restrained')
      if (!disabled) {
        feature('danger_sense')
        if (inTurn('dodge') && movement(c).speed > 0) effect('advantage', 'turn.names.dodge')
      }
    }
    if (['int', 'wis', 'cha'].includes(ability)) feature('gnome__gnomish_cunning')
    if (protectedAura) feature('aura_of_protection', '', 'bonus', Math.max(1, abilityMod(c.abilities.cha)))
    feature('elf__fey_ancestry', 'charm')
    feature('halfling__brave', 'fear')
    feature('dwarf__dwarven_resilience', 'poison')
    feature('aberrant_sorcery__psychic_defenses', 'charmFear')
    feature('abjurer__spell_resistance', 'spellSave')
    feature('oath_of_devotion__holy_nimbus', 'nimbus')
    if (ability === 'con') {
      feature('war_caster', request.concentration ? '' : 'focus')
      feature('eldritch_mind', request.concentration ? '' : 'focusMind')
      if (request.concentration) {
        if (!has('eldritch_mind')) feature('eldritch_invocations', 'mind')
        feature('metamagic', 'extended')
      }
    }
  }
  if (death) {
    feature('durable')
    feature('champion__survivor')
  }
  let criticalOnHit = false
  if (attack) {
    for (const id of targetConditions) {
      // Unconscious includes Prone, which also matters at a distance.
      if (!answers.target?.[id] && !(id === 'prone' && answers.target?.unconscious)) continue
      const worse = id === 'invisible' || (id === 'prone' && !answers.near)
      effect(worse ? 'disadvantage' : 'advantage', characterLabel(c, 'conditions', id))
      effects.at(-1).target = true
      if (answers.near && ['paralyzed', 'unconscious'].includes(id)) criticalOnHit = true
    }
    for (const id of ['blinded', 'prone', 'restrained']) condition(id)
    for (const id of incapacitating) condition(id, 'blocked')
    condition('charmed', 'blocked', 'charmer')
    condition('grappled', 'disadvantage', 'otherTarget')
    if (active.has('invisible')) effect('advantage', characterLabel(c, 'conditions', 'invisible'), 'unseen', 0, true)
    if (request.heavy && c.abilities[request.ranged ? 'dex' : 'str'] < 13) effect('disadvantage', 'dice.heavy')
    if (request.rangedWeapon) feature('archery', '', 'bonus', 2)
    if (request.ranged && !(request.rangedWeapon && has('sharpshooter'))) {
      effect('disadvantage', 'attacks.range', 'longRange', 0, !!request.longRange)
      if (!(request.crossbow && has('crossbow_expert'))) effect('disadvantage', 'attacks.range', 'closeRange', 0, !!request.near)
    }
    if (kind === 'spellAttack' && !has('spell_sniper')) effect('disadvantage', 'attacks.range', 'closeSpell')
    if (ability === 'str') feature('reckless_attack', 'reckless')
    if (kind === 'spellAttack') feature('innate_sorcery', 'sorcery', 'advantage', 0, inTurn('innate_sorcery'))
    if (c.combat?.aiming) effect('advantage', characterLabel(c, 'feature', 'steady_aim'))
    else if (!c.combat) feature('steady_aim', 'aim')
    if (!c.combat || (c.combat.turn === 1 && !c.combat.waiting)) feature('assassin__assassinate', 'firstTurn')
    feature('grappler', 'heldTarget')
    feature('precise_hunter', 'marked')
    feature('studied_attacks', 'missed')
    feature('mounted_combatant', 'mounted')
    feature('oath_of_vengeance__vow_of_enmity', 'vow')
    feature('trickery_domain__invoke_duplicity', 'illusion')
    feature('circle_of_the_moon__moonlight_step', 'moonlight')
    if (!request.ranged) feature('warrior_of_shadow__shadow_step', 'shadow')
    feature('great_old_one_patron__clairvoyant_combatant', 'clairvoyant')
    if (inTurn('feinting_attack')) effect('advantage', characterLabel(c, 'maneuvers', 'feinting_attack'), 'feint')
    if (inTurn('mastery/vex')) effect('advantage', characterLabel(c, 'masteryRules', 'vex'), 'vex')
  }
  feature('lucky', 'lucky')
  feature('wild_magic_sorcery__tides_of_chaos', 'chaos')
  const enabled = effects.filter(e => e.enabled)
  const includes = type => enabled.some(e => e.type === type)
  const advantage = includes('advantage')
  const disadvantage = includes('disadvantage')
  const mode = advantage === disadvantage ? 'normal' : advantage ? 'advantage' : 'disadvantage'
  const bonus = enabled.reduce((sum, e) => sum + (e.type === 'bonus' ? e.amount : 0), base)
  const criticalAt = kind !== 'attack' ? 20 : has('champion__superior_critical') ? 18 : has('champion__improved_critical') ? 19 : 20
  return { test, effects, base, mode, bonus, criticalAt, criticalOnHit, attack, cancelled: advantage && disadvantage,
    blockReason: enabled.find(e => e.type === 'fail' || e.type === 'blocked')?.type,
    minimum: includes('minimum') ? 10 : 0,
    survivor: death && has('champion__survivor'), luck: features.get('halfling__luck') }
}

export function extraDamage(c) {
  const options = []
  const features = grants(c)
  const rogue = c.classes.find(cl => baseId(cl.classId) === 'rogue')
  const sneak = rogue && getClassLevelValue(rogue.classId, rogue.level, 'sneakAttack')
  if (sneak && features.has('sneak_attack')) options.push({ name: features.get('sneak_attack'), formula: sneak })
  const smite = c.spellcasting.spells.find(s => baseId(s.catalogId) === 'divine_smite')
  if (smite) options.push({ name: smite.name, formula: '2d8' })
  const superiority = getCharacterResourcePools(c).find(pool => baseId(pool.id) === 'battle_master__combat_superiority')
  if (superiority?.die) options.push({ name: features.get('battle_master__combat_superiority'), formula: '1' + superiority.die })
  const mark = c.spellcasting.spells.find(s => s.id === c.concentration?.id && baseId(s.catalogId) === 'hunters_mark')
  if (mark) options.push({ name: mark.name, formula: features.has('foe_slayer') ? '1d10' : '1d6' })
  return options
}

// Suggestions only. A spell description can list several targets, levels or
// alternative effects. No slot or scaling is inferred from free text.
export function spellFormulae(spell) {
  const matches = String(spell.description ?? '').match(/\b\d+d\d+\b/gi) ?? []
  return [...new Set(matches.filter(parseDice))].slice(0, 14)
}
