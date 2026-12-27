import { z } from 'zod'
import { get } from 'svelte/store'
import { t as translate } from '../i18n/index.js'
import { attackWeapon } from './attackDetails.js'
import { trainedWithWeapon } from './creationDraft.js'
import { getWeapon, WEAPONS } from './dataAccess.js'
import { baseId } from './data/sourceIndex.js'
import { abilityMod, proficiencyBonus, totalLevel } from './dndCalc.js'
import { prepareRoll } from './dice.js'
import { thrownSupply, weaponSupply } from './combatSupplies.js'
import { weaponRange } from './gridAttacks.js'
import { damageTypes, normalizeType } from './tableDamage.js'
import { archeryBonus, thrownDamageBonus, weaponConditions, weaponTraits } from './rollGrants.js'

export const ammoIds = ['arrows', 'bolts', 'sling_bullets', 'needles', 'firearm_bullets']
const bonus = z.number().int().min(-99).max(99)
const distance = z.number().int().min(1).max(9999)
const ref = z.string().min(1).max(150)
export const handlingSchema = z.object({
  str: bonus, dex: bonus, pb: bonus, trained: z.array(ref).max(512), masteries: z.array(ref).max(512),
  archery: z.boolean(), thrown: z.boolean(), dual: z.boolean(), expert: z.boolean(),
  sharpshooter: z.boolean().optional(), criticalAt: z.literal([18, 19, 20]).optional(),
  heavyMeleePenalty: z.boolean().optional(), heavyRangedPenalty: z.boolean().optional(),
})
// A transferable description has no personal IDs, proficiency, rolled
// damage or active mastery. All those belong to the wielder.
export const weaponSchema = z.object({
  base: ref.optional(), dice: z.string().max(120), hitBonus: bonus, damageBonus: bonus,
  type: z.enum(['', ...damageTypes]), ranged: z.boolean(), finesse: z.boolean(),
  light: z.boolean(), heavy: z.boolean().optional(), twoHands: z.boolean(), crossbow: z.boolean(),
  ammo: z.enum(ammoIds).optional(), thrown: z.boolean(), reach: distance, range: distance, long: distance,
  mastery: z.string().max(50).optional(),
}).refine(w => w.long >= w.range && !!prepareRoll({ formula: w.dice, critical: true }))

export function weaponTraining(c, traits = weaponTraits(c)) {
  return { str: abilityMod(c.abilities.str), dex: abilityMod(c.abilities.dex), pb: proficiencyBonus(totalLevel(c)),
    trained: WEAPONS.filter(w => trainedWithWeapon(c, w)).map(w => baseId(w.id)),
    masteries: c.weaponMasteries.map(baseId), ...traits }
}

export function weaponSpec(row) {
  const a = row.attack
  const w = attackWeapon(a) ?? getWeapon(a.baseWeaponId)
  const ranged = w ? w.kind === 'ranged' : row.ammunition
  const throwing = thrownSupply(a, w, row, 1)
  const profile = { profile: a, melee: !ranged }
  const melee = weaponRange(profile, false)
  const range = throwing ? weaponRange({ ...profile, throwing }, true) : melee
  if (!range) return
  const spec = weaponSchema.safeParse({
    base: w?.id, dice: a.damageDice, hitBonus: a.extraBonus ?? 0, damageBonus: a.extraDamageBonus ?? 0,
    type: normalizeType(a.damageType), ranged, finesse: w?.properties.some(p => p.id === 'finesse') ??
      /accurata|finesse/i.test(a.properties), light: row.light, twoHands: row.twoHands,
    ...(w?.properties.some(p => p.id === 'heavy') && { heavy: true }),
    crossbow: !!baseId(w?.id)?.endsWith('_crossbow'), ammo: weaponSupply([], w?.id)?.ammo,
    thrown: !!throwing, reach: melee?.normal ?? 5, range: range.normal, long: range.max,
    mastery: baseId(a.mastery || w?.mastery || undefined),
  })
  return spec.success ? spec.data : undefined
}

// Manual stat blocks supply a fixed damage formula. They have no
// transferable ability score or proficiency.
export function manualSpec(a) {
  if (!a) return
  const melee = a.melee ?? a.long <= 10
  const result = weaponSchema.safeParse({ dice: a.damage, hitBonus: 0, damageBonus: 0,
    type: a.damageType ?? '', ranged: !melee, finesse: false, light: !!a.light, twoHands: false,
    crossbow: false, thrown: false, reach: a.range, range: a.range, long: a.long })
  return result.success ? result.data : undefined
}

export function wielding(w, training) {
  const ability = w.ranged || (w.finesse && training?.dex > training?.str) ? 'dex' : 'str'
  const proficient = !!training?.trained.includes(baseId(w.base))
  const mod = training?.[ability] ?? 0
  return { ability, proficient, mod, hit: mod + w.hitBonus + (proficient ? training.pb : 0) + archeryBonus(w.ranged, training) }
}

export function equipWeapon(p, item, source) {
  const w = item.spec
  const t = p.handling
  const { mod, hit, physical } = item.personal ?? wielding(w, t)
  const weapon = 1 + Math.max(-1, ...p.attacks.map(a => a.weapon ?? -1), ...p.load.map(o => o.weapon ?? -1))
  const support = w.twoHands || !!(w.ammo && !(t?.expert && w.crossbow))
  const attacks = [...p.attacks]
  function mode(thrown) {
    const melee = !w.ranged && !thrown
    const bonus = mod + w.damageBonus + (thrown ? thrownDamageBonus(t) : 0)
    const damage = w.dice + (bonus ? (bonus > 0 ? '+' : '') + bonus : '')
    const ammo = w.ammo && p.load.filter(o => o.kind === 'ammo' && baseId(o.ref) === w.ammo)
    const name = item.name + (thrown ? ' · ' + get(translate)('turn.throw') : '')
    attacks.push({ weapon, name, melee, hit: t ? hit : source?.hit ?? hit, damage,
      ...(physical === false && { physical }),
      ...weaponConditions(w.ranged, w.heavy, t),
      damageType: w.type, light: w.light, extra: t?.dual ? 0 : -Math.max(0, mod),
      ability: mod, dc: 8 + mod + (t?.pb ?? 0),
      range: melee ? w.reach : w.range, long: melee ? w.reach : w.long,
      ...(w.mastery && t?.masteries.includes(baseId(w.base)) && { mastery: w.mastery }),
      ...(w.thrown && { stock: 'throw/received/' + weapon, consume: thrown, remaining: item.qty }),
      ...(ammo && { stock: w.ammo, consume: true, remaining: ammo.reduce((n, o) => n + o.qty, 0) }) })
  }
  if (!w.ranged || !w.thrown) mode(false)
  if (w.thrown) mode(true)
  return { attacks, item: { ...item, weapon, support } }
}

// An unequipped weapon in the original pack has no attack until it is
// actually drawn. Keep its slot and the original local stack association.
export function unpack(p, slot) {
  const item = p.load[slot]
  if (!item.packed) return p
  const unpacked = { ...item, packed: false }
  const ready = item.kind === 'weapon' && item.spec ? equipWeapon(p, unpacked) : { item: unpacked, attacks: p.attacks }
  return { ...p, attacks: ready.attacks, load: p.load.map((o, i) => i === slot ? ready.item : o) }
}
