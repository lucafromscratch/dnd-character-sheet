import { z } from 'zod'
import { armorRating } from './armorClass.js'

export const categories = ['light', 'medium', 'heavy', 'shields']
const value = z.number().int().min(-99).max(99)
const rating = value.nonnegative()
export const armorProfileSchema = z.object({
  dex: value, str: value, trained: z.array(z.enum(categories)).max(4),
  unarmored: value, withShield: value, armoredBonus: value,
})
export const armorSchema = z.union([
  z.object({ category: z.literal('shields'), ac: z.object({ bonus: rating }) }),
  z.object({ category: z.enum(['light', 'medium', 'heavy']),
    ac: z.object({ base: rating, addDex: z.boolean(), dexMax: value.nullish() }),
    strengthReq: value.nullish(), stealthDisadvantage: z.boolean().optional() }),
])
export const isArmor = item => item?.kind === 'armor' || item?.kind === 'shield'
export const standardShield = { category: 'shields', ac: { bonus: 2 } }
export function armorSpec(record) {
  const { category, ac, strengthReq, stealthDisadvantage } = record
  if (category === 'shields') return { category, ac: { bonus: ac.bonus } }
  return { category, ac: { base: ac.base, addDex: !!ac.addDex, dexMax: ac.dexMax ?? null },
    strengthReq: strengthReq ?? null, stealthDisadvantage: !!stealthDisadvantage }
}

export function validArmor(item) {
  if (!isArmor(item)) return !item.armor
  if (item.counter != null || item.weapon != null || item.spec) return false
  return item.kind === 'shield' ? !item.armor || item.armor.category === 'shields'
    : !!item.armor && item.armor.category !== 'shields'
}

export function validOutfit(p) {
  const hands = Object.values(p.grip ?? {}).map(i => p.load?.[i])
  return (p.worn == null || (Number.isInteger(p.worn) && p.load?.[p.worn]?.kind === 'armor' && p.load[p.worn].qty > 0)) &&
    !hands.some(item => item?.kind === 'armor') && hands.filter(item => item?.kind === 'shield').length <= 1
}

export const shieldSlot = p => Object.values(p.grip ?? {}).find(i => p.load?.[i]?.kind === 'shield')
export const wearing = (p, slot) => p.worn === slot || shieldSlot(p) === slot
const suit = p => p.load?.[p.worn]?.armor
export const untrained = p => !!(suit(p) && p.armorProfile && !p.armorProfile.trained.includes(suit(p).category))
export const tooHeavy = p => !!(suit(p)?.strengthReq > p.armorProfile?.str)

// Unlinked creatures use the AC entered by the GM as their unarmored
// defense. Old encounters can contain shields without a separate spec.
export function outfitRating(p) {
  const shield = p.load?.[shieldSlot(p)]
  return armorRating(p.armorProfile ?? { dex: 0, unarmored: 10, withShield: 10,
    trained: categories, armoredBonus: 0 }, suit(p), shield && (shield.armor ?? standardShield))
}

// The effect of a manual AC correction is independent of the outfit.
// Temporary magic is applied separately by defense() at roll time.
export function changeOutfit(p, slot, don, side) {
  const item = p.load[slot]
  const next = { ...p, changing: null }
  if (item.kind === 'shield') next.grip = { ...p.grip, [side]: don ? slot : null }
  else next.worn = don ? slot : null
  if (!p.armorProfile) {
    const unarmored = p.ac - (outfitRating(p) - 10)
    next.armorProfile = { dex: 0, str: 10, trained: categories, unarmored, withShield: unarmored, armoredBonus: 0 }
  }
  next.ac = outfitRating(next) + (p.armorProfile ? p.ac - outfitRating(p) : 0)
  const style = next.worn != null || shieldSlot(next) != null ? 'armored' : 'bare'
  next.attacks = p.attacks.map(a => a.unarmed ? { ...a, ...a.unarmed[style] } : a)
  if (item.kind === 'armor') {
    const heavy = suit(next)?.category === 'heavy'
    if (heavy) next.effects = p.effects?.filter(e => e.key !== 'rage')
    next.counters = p.counters?.map(c => c.effect === 'rage' ? { ...c, blocked: heavy } : c)
  }
  return next
}

// One round is six seconds. Shields take one Utilize action, never a
// free object interaction. A timed change completes on the next turn
// boundary after the last full round has elapsed.
export function armorRounds(item, don) {
  if (item.kind === 'shield') return 0
  const times = { light: [10, 10], medium: [50, 10], heavy: [100, 50] }
  return times[item.armor.category][don ? 0 : 1]
}
