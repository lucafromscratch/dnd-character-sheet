import { getWeapon } from './dataAccess.js'
import { attackWeapon } from './attackDetails.js'
import { archeryBonus, weaponTraits } from './rollGrants.js'

export { getSpellcastingAbility, isCaster } from './spellcasting.js'

export const abilityMod = (score) => Math.floor((score - 10) / 2)

// Effects (e.g. Alert) grant a bonus independent of the Dexterity modifier.
export const getInitiative = c => Number(c.initiativeBonus ?? 0) +
  (c.initiativeAddDex ? abilityMod(c.abilities.dex) : 0)

export const formatMod = (mod) => (mod >= 0 ? `+${mod}` : `${mod}`)

/** Proficiency bonus is based on TOTAL character level (sum across classes). */
export const proficiencyBonus = (totalLevel) => {
  if (totalLevel <= 4) return 2
  if (totalLevel <= 8) return 3
  if (totalLevel <= 12) return 4
  if (totalLevel <= 16) return 5
  return 6
}

export const getSavingThrowMod = (abilityId, character) => {
  const base = abilityMod(character.abilities[abilityId])
  const pb = proficiencyBonus(totalLevel(character))
  return base + (character.savingThrowProfs[abilityId] ? pb : 0)
}

/**
 * Skill proficiency is no longer a free toggle — it's derived from the list of
 * sources that granted it (class skill choice, background, a feature, or a
 * deliberate manual entry). Returns 0 (none), 1 (proficient), or 2 (expertise).
 */
export const getSkillProfLevel = (skillId, character) => {
  const override = character.skillOverrides?.[skillId]
  if (override?.mode === 'proficiency') return Math.max(0, Math.min(2, Number(override.level) || 0))
  const sources = character.skillProfSources?.[skillId] || []
  if (sources.length === 0) return 0
  return sources.some(s => s.level === 2) ? 2 : 1
}

export const getSkillMod = (skillId, abilityId, character) => {
  const override = character.skillOverrides?.[skillId]
  if (override?.mode === 'bonus' && Number.isFinite(Number(override.value))) return Number(override.value)
  const base = abilityMod(character.abilities[abilityId])
  const pb = proficiencyBonus(totalLevel(character))
  const prof = getSkillProfLevel(skillId, character)
  return base + (prof === 2 ? pb * 2 : prof === 1 ? pb : 0)
}

export const getPassiveScore = (skillMod) => 10 + skillMod

export const totalLevel = (character) =>
  (character.classes || []).reduce((sum, c) => sum + c.level, 0)

/** Attack bonus: ability modifier + (proficiency bonus if proficient) + manual extra bonus. */
export const baseAttackBonus = (attack, character) => {
  const abilityScore = character.abilities[attack.ability] ?? 10
  const mod = abilityMod(abilityScore)
  const pb = attack.proficient ? proficiencyBonus(totalLevel(character)) : 0
  return mod + pb + (attack.extraBonus || 0)
}

// The roller lists the style as a separate effect. Previews and exported
// profiles include it in the displayed total, before situational modifiers.
export function getAttackBonus(attack, character, traits = weaponTraits(character)) {
  const weapon = attackWeapon(attack) ?? getWeapon(attack.baseWeaponId)
  const base = baseAttackBonus(attack, character)
  return base + archeryBonus(weapon?.kind === 'ranged', traits)
}

export const getDamageBonus = (attack, character) => {
  const abilityScore = character.abilities[attack.ability] ?? 10
  const mod = abilityMod(abilityScore)
  return mod + (attack.extraDamageBonus || 0)
}

export const getSpellSaveDC = (character) => {
  const manual = character.spellcasting?.manualStats?.saveDC
  if (manual !== undefined && manual !== null && Number.isFinite(Number(manual))) return Number(manual)
  const ab = character.spellcasting?.ability
  if (!ab) return null
  return 8 + proficiencyBonus(totalLevel(character)) + abilityMod(character.abilities[ab])
}

export const getSpellAttackBonus = (character) => {
  const manual = character.spellcasting?.manualStats?.attackBonus
  if (manual !== undefined && manual !== null && Number.isFinite(Number(manual))) return Number(manual)
  const ab = character.spellcasting?.ability
  if (!ab) return null
  return proficiencyBonus(totalLevel(character)) + abilityMod(character.abilities[ab])
}

export const getCarryingCapacity = (character) => character.abilities.str * 7.5 // kg

export const hpBarColor = (current, max) => {
  if (max === 0) return '#2a6a9b'
  const pct = current / max
  if (pct > 0.6) return '#2a8c46'
  if (pct > 0.3) return '#c9a84c'
  return '#b52222'
}
