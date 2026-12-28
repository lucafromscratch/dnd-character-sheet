// @ts-check
/** @import { Ability, Scores, ClassLevel } from './models' */
import { getClass, getSubclass } from './dataAccess.js'

/** Requisiti per prendere un livello in una classe (regole 2024): 13 nelle caratteristiche primarie.
 * @param {string} classId
 * @param {Scores} abilities
 */
function meetsMulticlassPrerequisite(classId, abilities) {
  const cls = getClass(classId)
  if (!cls) return false
  /** @param {Ability} ability */
  const ok = (ability) => (abilities?.[ability] ?? 0) >= 13
  return cls.primaryMode === 'or' ? cls.primaryAbility.some(ok) : cls.primaryAbility.every(ok)
}

/** Con il multiclasse bisogna soddisfare i requisiti sia della classe attuale sia di quella nuova.
 * @param {string[]} classIds
 * @param {Scores} abilities
 */
export const meetsMulticlassPrerequisites = (classIds, abilities) => classIds.every((id) => meetsMulticlassPrerequisite(id, abilities))



/**
 * Livello da incantatore combinato (regole 2024): tutti i livelli di bardo, chierico, druido, stregone e mago;
 * metà dei livelli (per eccesso) di paladino e ranger; un terzo (per difetto) del Cavaliere Mistico e del
 * Mistificatore Arcano. Il Warlock usa Magia del Patto e non conta.
 * @param {ClassLevel[]} classes
 */
export function multiclassCasterLevel(classes) {
  let level = 0
  for (const c of classes) {
    const cls = getClass(c.classId)
    const sub = c.subclassId ? getSubclass(c.subclassId) : null
    if (cls?.spellcasting) {
      const type = cls.spellcasting.type
      if (type === 'full') level += c.level
      else if (type === 'half') level += Math.ceil(c.level / 2)
    } else if (sub?.spellcasting) {
      level += Math.floor(c.level / 3)
    }
  }
  return level
}

// Slot per livello da incantatore combinato (1-20); indice 0 = slot di 1° livello.
export const MULTICLASS_SPELL_SLOTS = [
  [2,0,0,0,0,0,0,0,0], [3,0,0,0,0,0,0,0,0], [4,2,0,0,0,0,0,0,0], [4,3,0,0,0,0,0,0,0],
  [4,3,2,0,0,0,0,0,0], [4,3,3,0,0,0,0,0,0], [4,3,3,1,0,0,0,0,0], [4,3,3,2,0,0,0,0,0],
  [4,3,3,3,1,0,0,0,0], [4,3,3,3,2,0,0,0,0], [4,3,3,3,2,1,0,0,0], [4,3,3,3,2,1,0,0,0],
  [4,3,3,3,2,1,1,0,0], [4,3,3,3,2,1,1,0,0], [4,3,3,3,2,1,1,1,0], [4,3,3,3,2,1,1,1,0],
  [4,3,3,3,2,1,1,1,1], [4,3,3,3,3,1,1,1,1], [4,3,3,3,3,2,1,1,1], [4,3,3,3,3,2,2,1,1],
]

/** @param {ClassLevel[]} classes */
export function getMulticlassSpellSlots(classes) {
  const level = multiclassCasterLevel(classes)
  return level > 0 ? MULTICLASS_SPELL_SLOTS[Math.min(level, 20) - 1] : null
}
