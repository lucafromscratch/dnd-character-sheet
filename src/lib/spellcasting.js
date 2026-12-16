import { getClass, getSubclass, getSubclassSpellEntry } from './dataAccess.js'
import { MULTICLASS_SPELL_SLOTS, multiclassCasterLevel } from './multiclass.js'

/** Caratteristica da incantatore: prima quella impostata sulla scheda, poi quella di classe o sottoclasse. */
export const getSpellcastingAbility = (character) => {
  if (!character) return ''

  if (character.spellcasting?.ability) return character.spellcasting.ability

  const classSpellcasting = (character.classes || [])
    .map(entry => getClass(entry.classId))
    .find(cls => cls?.spellcasting)?.spellcasting

  if (classSpellcasting?.ability) return classSpellcasting.ability

  const subclassSpellcasting = (character.classes || [])
    .map(entry => (entry.subclassId ? getSubclass(entry.subclassId) : null))
    .find(sub => sub?.spellcasting)?.spellcasting

  if (subclassSpellcasting?.ability) return subclassSpellcasting.ability

  return ''
}

/** Il personaggio sa lanciare incantesimi? */
export const isCaster = (character) => !!getSpellcastingAbility(character)

// ---------------------------------------------------------------- slot di incantesimo
const casterEntries = (classes) => (classes || []).filter((entry) => {
  const cls = getClass(entry.classId)
  if (cls?.spellcasting) return cls.spellcasting.type !== 'pact'
  return Boolean(entry.subclassId && getSubclass(entry.subclassId)?.spellcasting)
})

/**
 * Slot di incantesimo totali (indice 0 = 1° livello) e slot di Magia del Patto (Warlock).
 * Con una sola classe incantatrice vale la sua tabella; con più classi si usa la tabella combinata.
 */
export const getSpellSlotTotals = (classes) => {
  const empty = Array(9).fill(0)
  const casters = casterEntries(classes)
  let slots = empty
  if (casters.length === 1) {
    const entry = casters[0]
    const cls = getClass(entry.classId)
    if (cls?.spellcasting) {
      slots = cls.levels.find((l) => l.level === entry.level)?.spellSlots ?? empty
    } else {
      const sub = getSpecificSubclassSlots(entry)
      slots = sub ?? empty
    }
  } else if (casters.length > 1) {
    const level = multiclassCasterLevel(classes)
    slots = level > 0 ? MULTICLASS_SPELL_SLOTS[Math.min(level, 20) - 1] : empty
  }
  const pactEntry = (classes || []).find((entry) => getClass(entry.classId)?.spellcasting?.type === 'pact')
  const pact = pactEntry ? getClass(pactEntry.classId).levels.find((l) => l.level === pactEntry.level)?.pactSlots ?? null : null
  return { slots, pact }
}

const getSpecificSubclassSlots = (entry) => {
  const row = getSubclassSpellEntry(entry.subclassId, entry.level)
  if (!row) return null
  return Array.from({ length: 9 }, (_, i) => row.slots?.[String(i + 1)] ?? 0)
}

/** Livello massimo di incantesimo lanciabile con gli slot attuali (0 se solo trucchetti). */
export const getMaxSpellLevel = (classes) => {
  const { slots, pact } = getSpellSlotTotals(classes)
  const normal = slots.reduce((max, n, i) => (n > 0 ? i + 1 : max), 0)
  return Math.max(normal, pact?.level ?? 0)
}
