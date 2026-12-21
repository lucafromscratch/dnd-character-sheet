// Resource definitions are derived independently from static effects; the
// existing pool and rest helpers remain for the current character sheet.

import {
  CLASSES,
  SUBCLASSES,
  findFeature,
  findSubclassFeature,
  findFeat,
  getSubclass,
  getPsionicDice,
  getClassLevelValue,
} from './dataAccess.js'
import { baseId } from './data/sourceIndex.js'
import { abilityMod, proficiencyBonus, totalLevel } from './dndCalc.js'
import { normalizeEffectsInput } from './effectAdapter.js'
import { normalizeUses } from './resourceDefinitions.js'
import { applyEffects } from './effects.js'
import { applyEffectPatch } from './effectPatch.js'

// featureId -> { classId, level } for class features
const classFeatureOwners = new Map()
for (const cls of CLASSES) {
  for (const entry of cls.levels) {
    for (const featureId of entry.features) {
      if (!classFeatureOwners.has(featureId)) classFeatureOwners.set(featureId, { classId: cls.id, level: entry.level })
    }
  }
}

// featureId -> { subclassId, classId, level } for subclass features
const subclassFeatureOwners = new Map()
for (const sub of SUBCLASSES) {
  for (const entry of sub.levels) {
    for (const featureId of entry.features) {
      if (!subclassFeatureOwners.has(featureId)) subclassFeatureOwners.set(featureId, { subclassId: sub.id, classId: sub.classId, level: entry.level })
    }
  }
}

// Class tables store bare IDs. Spent uses stay keyed by the original sheet ID.
const featureOwner = id => classFeatureOwners.get(baseId(id)) || subclassFeatureOwners.get(baseId(id))

/** The class feature, subclass feature, or feat record for an id, or null. */
export const getResourceFeatureRecord = (featureId) =>
  findFeature(featureId) || findSubclassFeature(featureId) || findFeat(featureId) || null

/** Character level in the class that grants this feature (0 when the class isn't taken). */
export const getFeatureClassLevel = (char, featureId) => {
  const owner = featureOwner(featureId)
  if (!owner) return 0
  const entry = (char?.classes || []).find(cl => baseId(cl.classId) === owner.classId)
  return entry?.level ?? 0
}

/** Resource grants are derived separately from static character effects. */
export const getCharacterResourceDefinitions = (char, { onDiagnostic } = {}) => {
  if (!char) return []

  return (char.features || []).flatMap((stored) => {
    if (!stored || typeof stored.id !== 'string') return []
    const record = getResourceFeatureRecord(stored.id)
    if (!record?.uses) return []
    const owner = featureOwner(stored.id)
    const source = stored.source ?? (
      owner && 'subclassId' in owner
        ? `subclass:${owner.subclassId}`
        : owner
          ? `class:${owner.classId}`
          : `feat:${stored.id}`
    )
    const definition = normalizeUses(record.uses, {
      id: stored.id,
      resourceId: stored.resourceId ?? record.resourceId ?? record.uses.resourceId,
      name: record.name,
      source,
    }, onDiagnostic)
    return definition ? [definition] : []
  })
}

/** Availability view over the existing spent-use state; no consumption is performed here. */
export const getCharacterResourceAvailability = (char, options) =>
  getCharacterResourceDefinitions(char, options).map((definition) => {
    const storedSpent = Number(char?.resources?.[definition.id]?.used ?? 0)
    const spent = Number.isFinite(storedSpent)
      ? Math.min(definition.max, Math.max(0, Math.trunc(storedSpent)))
      : 0
    return {
      resourceId: definition.id,
      maxUses: definition.max,
      currentUses: definition.max - spent,
      source: definition.source,
    }
  })

const pickByLevel = (base, byLevel, level) => {
  let value = base
  for (const [key, scaled] of Object.entries(byLevel || {})) {
    if (level >= Number(key)) value = scaled
  }
  return value
}

/** Quanti usi ha un privilegio: colonna della tabella di classe, formula (per livello / modificatore) o valori fissi. */
const poolTotal = (uses, owner, level, char) => {
  if (uses.column && owner) {
    const value = getClassLevelValue(owner.classId, level, uses.column)
    if (Number.isFinite(value)) return value
  }
  if (uses.perLevel) return uses.perLevel * level
  if (uses.abilityMod) return Math.max(uses.min ?? 0, abilityMod(char.abilities?.[uses.abilityMod] ?? 10))
  return pickByLevel(uses.base ?? 1, uses.byLevel, level)
}

/**
 * Describes every limited-use feature the character currently owns.
 * Returns entries like:
 *   { id, name, kind: 'uses', total, recharge, shortRestRegain }
 *   { id, name, kind: 'dice', total, die, recharge, upgradeOf }
 */
export const getCharacterResourcePools = (char) => {
  if (!char) return []
  const pools = []

  for (const stored of char.features || []) {
    if (stored.customFeat) {
      const total = stored.benefits?.uses
      if (Number.isInteger(total) && total > 0 && total <= 99) {
        pools.push({ id: stored.id, kind: 'uses', total, source: stored.source,
          recharge: stored.benefits.recharge === 'short' ? 'short' : 'long' })
      }
      continue
    }
    if (stored.id === 'gnome__gnomish_lineage' && char.speciesChoices?.[stored.id] === 'forest_gnome') {
      pools.push({ id: stored.id, kind: 'uses', total: proficiencyBonus(totalLevel(char)),
        recharge: 'long', spell: 'speak_with_animals', source: stored.source })
      continue
    }
    const record = getResourceFeatureRecord(stored.id)
    if (!record) continue
    const owner = featureOwner(stored.id)
    const level = owner ? getFeatureClassLevel(char, stored.id) : (char.classes?.[0]?.level ?? 0)
    if (owner && level === 0) continue // feature listed but the class was removed

    if (record.uses) {
      const total = poolTotal(record.uses, owner, level, char)
      if (total > 0) {
        pools.push({
          id: stored.id,
          kind: 'uses',
          total,
          recharge: pickByLevel(record.uses.recharge ?? 'long', record.uses.rechargeByLevel, level),
          shortRestRegain: record.uses.shortRestRegain ?? 0,
          die: record.uses.dieColumn && owner ? getClassLevelValue(owner.classId, level, record.uses.dieColumn) : undefined,
          source: stored.source,
        })
      }
    }
    if (record.dice) {
      // Some dice pools are described by the subclass table instead of the
      // feature itself (Psi Warrior's Psionic Energy Dice).
      const ownerSubclass = owner?.subclassId ? getSubclass(owner.subclassId) : null
      const fromSubclassTable = ownerSubclass?.psionicDice ? getPsionicDice(ownerSubclass.id, level) : null
      const total = fromSubclassTable?.count ?? pickByLevel(record.dice.base ?? 0, record.dice.byLevel, level)
      const die = fromSubclassTable?.die ?? pickByLevel(record.dice.die, record.dice.dieByLevel, level)
      if (total > 0) {
        pools.push({
          id: stored.id,
          kind: 'dice',
          total,
          die,
          recharge: record.dice.recharge ?? 'long',
          source: stored.source,
        })
      }
    }
  }

  return pools
}

/** A level 20 paladin can spend 100 points. Clamp to pool size in the view. */
export const getSpent = (char, poolId) => {
  const used = Number(char?.resources?.[poolId]?.used)
  return Number.isFinite(used) ? Math.max(0, Math.trunc(used)) : 0
}

/** How many attacks the Attack action grants (Extra Attack family), default 1. */
export const getAttacksPerAttackAction = (char) => {
  const effects = (char?.features || []).flatMap((stored) => {
    const record = getResourceFeatureRecord(stored.id)
    const attacksPerAttackAction = record?.grants?.attacksPerAttackAction
    if (typeof attacksPerAttackAction !== 'number' || !Number.isFinite(attacksPerAttackAction)) return []
    return normalizeEffectsInput({
      grants: { attacksPerAttackAction },
      source: stored.source ?? stored.id,
      level: stored.level ?? null,
    })
  })
  const { patch } = applyEffects(effects)
  return applyEffectPatch({ attacksPerAttackAction: 1 }, patch).attacksPerAttackAction
}

/**
 * Recomputes the spent counters after a rest.
 * Short rest: i pool con `shortRestRegain` recuperano solo quegli usi (Recuperare energie, Ira),
 * gli altri pool a ricarica breve si azzerano.
 * Long rest: every pool resets.
 */
export const rechargeAfterRest = (char, rest) => {
  const pools = getCharacterResourcePools(char)
  const next = { ...(char?.resources || {}) }

  for (const pool of pools) {
    const spent = next[pool.id]?.used ?? 0
    if (!spent) continue
    if (rest === 'long') {
      next[pool.id] = { ...next[pool.id], used: 0 }
    } else if (pool.shortRestRegain) {
      next[pool.id] = { ...next[pool.id], used: Math.max(0, spent - pool.shortRestRegain) }
    } else if (pool.recharge === 'short') {
      next[pool.id] = { ...next[pool.id], used: 0 }
    }
  }

  return next
}
