import { getSpecies, getClass, getSubclass } from './dataAccess.js'
import { baseId } from './data/sourceIndex.js'
import { characterLabel } from './characterCatalog.js'

// Use the same grants for a sheet roll and for a pawn, including older
// sheets that only stored the class progression or a qualified feature ID.
export function rollGrants(c) {
  const known = new Map()
  const add = id => {
    if (typeof id === 'string') known.set(baseId(id), { id })
  }
  for (const trait of getSpecies(c.speciesId)?.traits ?? []) add(trait.id ?? trait)
  for (const cl of c.classes ?? []) {
    for (const record of [getClass(cl.classId), getSubclass(cl.subclassId)]) {
      for (const row of record?.levels ?? []) if (row.level <= cl.level) row.features?.forEach(add)
    }
  }
  for (const f of c.features ?? []) {
    if (f.custom || f.customFeat || typeof f.id !== 'string') continue
    known.set(baseId(f.id), f)
  }
  for (const selection of Object.values(c.featureChoices ?? {})) {
    if (Array.isArray(selection)) selection.forEach(add)
  }
  // Only resolve catalog labels for effects actually shown by the roller.
  return {
    has: id => known.has(id),
    label(id) {
      const feature = known.get(id)
      return feature && (feature.name || characterLabel(c, 'feature', feature.id))
    },
  }
}

// Only these mechanical properties travel with the wielder. The same
// weapon may be drawn later or handed to someone with different training.
export function weaponTraits(c, grants = rollGrants(c)) {
  return {
    archery: grants.has('archery'),
    thrown: grants.has('thrown_weapon_fighting'),
    dual: grants.has('two_weapon_fighting'),
    expert: grants.has('crossbow_expert'),
    sharpshooter: grants.has('sharpshooter'),
    // Scores 12 and 13 have the same modifier but different Heavy penalties.
    heavyMeleePenalty: c.abilities.str < 13,
    heavyRangedPenalty: c.abilities.dex < 13,
    criticalAt: grants.has('champion__superior_critical') ? 18 : grants.has('champion__improved_critical') ? 19 : 20,
  }
}

// A thrown melee weapon is still a melee weapon.
export const archeryBonus = (rangedWeapon, traits) => rangedWeapon && traits?.archery ? 2 : 0
export const thrownDamageBonus = traits => traits?.thrown ? 2 : 0

export function weaponConditions(rangedWeapon, heavy, traits) {
  const penalty = rangedWeapon ? traits?.heavyRangedPenalty : traits?.heavyMeleePenalty
  return {
    ...(rangedWeapon && traits?.sharpshooter && { ignoreLongRange: true }),
    ...(heavy && penalty && { heavyPenalty: true }),
  }
}
