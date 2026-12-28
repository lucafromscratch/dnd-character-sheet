import { armorRecord } from './sheetEntries.js'
import { getClass, getFeat } from './dataAccess.js'
import { baseId } from './data/sourceIndex.js'
import { normalizeArmorProficiencies } from './proficiencies.js'
import { abilityMod } from './dndCalc.js'
import { normalizeFeatBenefits } from './effectAdapter.js'
import { applyEffects } from './effects.js'
import { applyStatisticPatch } from './effectPatch.js'
import { inspectCharacterCatalog } from './characterCatalog.js'

const classList = classes => (Array.isArray(classes) ? classes : [classes])
  .filter(entry => typeof entry === 'string' || (entry?.level ?? 0) > 0)
  .map(entry => typeof entry === 'string' ? entry : entry.classId)

export function armorTraining(classes, proficiencies = [], grants = []) {
  return normalizeArmorProficiencies([...proficiencies, ...classList(classes).flatMap((id, i) => {
    const cls = getClass(id)
    const secondary = i > 0 || grants.some(row => row.multiclass && baseId(row.classId) === baseId(id))
    return (secondary ? cls?.multiclass?.armor : cls?.armorProficiencies) ?? []
  })])
}

function defenses(scores, classes, proficiencies, grants) {
  const dex = abilityMod(Number(scores?.dex ?? 10))
  const con = abilityMod(Number(scores?.con ?? 10))
  const wis = abilityMod(Number(scores?.wis ?? 10))
  const trained = armorTraining(classes, proficiencies, grants)
  const classIds = classList(classes).map(baseId)
  const withShield = 10 + dex + (classIds.includes('barbarian') ? Math.max(0, con) : 0)
  const unarmored = classIds.includes('monk') ? Math.max(withShield, 10 + dex + wis) : withShield
  return { dex, str: Number(scores?.str ?? 10), trained, unarmored, withShield, armoredBonus: 0 }
}

export function armorRating(profile, body, shield) {
  const { dex, trained, unarmored, withShield, armoredBonus } = profile
  const base = body ? body.ac.base + armoredBonus +
    (body.ac.addDex ? Math.min(dex, body.ac.dexMax ?? 99) : 0) : shield ? withShield : unarmored
  return base + (shield && trained.includes('shields') ? shield.ac.bonus : 0)
}

function ratingOf(profile, equippedItems) {
  const armor = equippedItems.map(armorRecord).filter(Boolean)
  const shield = armor.find(item => item.category === 'shields')
  const suits = armor.filter(item => item.category !== 'shields')
  return suits.length ? Math.max(...suits.map(body => armorRating(profile, body, shield)))
    : armorRating(profile, null, shield)
}

export const calculateArmorClass = (scores, classes, equippedItems) =>
  ratingOf(defenses(scores, classes), equippedItems)

// Only numeric defenses and training categories need to travel with a pawn.
export function armorProfile(character) {
  const profile = defenses(character.abilities, character.classes, character.armorProficiencies, character.classGrants)
  const defense = Object.values(character.featureChoices || {}).flat()
    .some(id => typeof id === 'string' && baseId(id) === 'defense')
  const level = (character.classes ?? []).reduce((sum, entry) => sum + (Number(entry.level) || 0), 0)
  const effects = (character.features ?? []).flatMap((feature) => {
    const feat = getFeat(feature.id)
    const benefits = feature.customFeat ? feature.benefits : feat.benefits
    const statisticBenefits = (Array.isArray(benefits) ? benefits : [])
      .filter((benefit) => benefit?.type === 'modifyStatistic' && benefit.target === 'ac')
    return normalizeFeatBenefits(statisticBenefits, {
      source: `feat:${feat.id}`,
      level: feature.level ?? 1,
      choiceId: feat.id,
    })
  })
  const statisticPatch = applyEffects(effects).patch.statistics
  const bonus = applyStatisticPatch(
    { ac: 10 },
    statisticPatch,
    { level: Math.max(1, level) },
  ).ac - 10
  return { ...profile, unarmored: profile.unarmored + bonus, withShield: profile.withShield + bonus,
    armoredBonus: bonus + Number(defense) }
}

export const equippedRating = (character, profile = armorProfile(character)) =>
  ratingOf(profile, (character.equipment || []).filter(item => item.equipped && item.qty !== 0))

export const calculateCharacterArmorClass = (character, profile) => {
  // An unrelated edit must not erase the last known AC of an incomplete sheet.
  if (Number.isFinite(character.ac) && inspectCharacterCatalog(character).holdArmorClass) return character.ac
  return equippedRating(character, profile)
}
