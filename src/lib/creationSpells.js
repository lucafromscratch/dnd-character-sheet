// @ts-check
/** @import { Ability, ClassLevel, Spell } from './models' */
/** @typedef {{ level: number, cantripsKnown?: number, preparedSpells?: number }} SpellLevel */
/** @typedef {{ ability: Ability, list: string, cantrips: number, prepared: number, maxLevel: number }} Requirements */
import { getClass, getBackground, getSubclass, getFeat, getSubclassSpellEntry } from './dataAccess.js'
import { getMaxSpellLevel } from './spellcasting.js'

/** Quanti trucchetti e incantesimi scegliere, da quale lista e fino a che livello.
 * @param {ClassLevel} draft
 * @returns {Requirements | null}
 */
export const getSpellRequirements = (draft) => {
  const cls = getClass(draft.classId)
  if (!cls) return null
  const entry = { classId: draft.classId, level: draft.level, subclassId: draft.subclassId }
  if (cls.spellcasting) {
    /** @type {SpellLevel[]} */
    const levels = cls.levels
    const row = levels.find(l => l.level === draft.level)
    if (!row) return null
    return {
      ability: cls.spellcasting.ability, list: cls.spellcasting.spellList,
      cantrips: row.cantripsKnown ?? 0, prepared: row.preparedSpells ?? 0, maxLevel: getMaxSpellLevel([entry]),
    }
  }
  const sub = draft.subclassId ? getSubclass(draft.subclassId) : null
  const row = sub?.spellcasting ? getSubclassSpellEntry(sub.id, draft.level) : null
  if (!row) return null
  return {
    ability: sub.spellcasting.ability, list: sub.spellcasting.cantripList,
    cantrips: row.cantrips ?? 0, prepared: row.prepared ?? 0, maxLevel: getMaxSpellLevel([entry]),
  }
}

/**
 * @param {ClassLevel} draft
 * @param {Spell[]} spells
 */
export const spellOptions = (draft, spells) => {
  const req = getSpellRequirements(draft)
  if (!req) return { cantrips: [], leveled: [] }
  const list = spells.filter((s) => s.classes.includes(req.list))
  return { cantrips: list.filter((s) => s.level === 0), leveled: list.filter((s) => s.level >= 1 && s.level <= req.maxLevel) }
}

/** @param {{ backgroundId: string, useCustomFeat: boolean, backgroundFeatId: string }} draft */
export const getBackgroundSpellRequirements = (draft) => {
  if (draft.useCustomFeat || draft.backgroundFeatId) return null
  const bg = getBackground(draft.backgroundId)
  const feat = bg ? getFeat(bg.feat) : null
  /** @type {{ id: string }[] | undefined} */
  const variants = feat?.variants
  const variant = variants?.find(item => item.id === bg?.featChoice)
  return feat?.id === 'magic_initiate' && variant
    ? { list: variant.id, cantrips: 2, spell: 1 }
    : null
}
