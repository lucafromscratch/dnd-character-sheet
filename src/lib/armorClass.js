import { findItem, getFeat } from './dataAccess.js'
import { abilityMod } from './dndCalc.js'
import { normalizeFeatBenefits } from './effectAdapter.js'
import { applyEffects } from './effects.js'
import { applyStatisticPatch } from './effectPatch.js'
import { inspectCharacterCatalog } from './characterCatalog.js'

/** CA calcolata da armatura e scudo equipaggiati, oppure dalla difesa senza armatura. */
export const calculateArmorClass = (scores, classes, equippedItems) => {
  const dex = abilityMod(Number(scores?.dex ?? 10))
  const con = abilityMod(Number(scores?.con ?? 10))
  const wis = abilityMod(Number(scores?.wis ?? 10))
  const armorItems = equippedItems.map(item => findItem(item.ref)).filter(item => item?.kind === 'armor')
  const bodyArmor = armorItems
    .filter(item => item.category !== 'shields')
    .map(item => item.ac.addDex
      ? item.ac.base + Math.min(dex, item.ac.dexMax ?? 99)
      : item.ac.base)
  const shield = armorItems.find(item => item.category === 'shields')
  const shieldBonus = shield?.ac.bonus ?? 0
  const classIds = (Array.isArray(classes) ? classes : [classes])
    .filter(entry => typeof entry === 'string' || (entry?.level ?? 0) > 0)
    .map(entry => typeof entry === 'string' ? entry : entry.classId)

  let base = bodyArmor.length ? Math.max(...bodyArmor) : 10 + dex
  if (!bodyArmor.length && classIds.includes('barbarian')) base = Math.max(base, 10 + dex + con)
  if (!bodyArmor.length && !shield && classIds.includes('monk')) base = Math.max(base, 10 + dex + wis)

  return base + shieldBonus
}

export const calculateCharacterArmorClass = (character) => {
  // An unrelated edit must not erase the last known AC of an incomplete sheet.
  if (Number.isFinite(character.ac) && inspectCharacterCatalog(character).holdArmorClass) return character.ac
  let armorClass = calculateArmorClass(
    character.abilities,
    character.classes || [],
    (character.equipment || []).filter(item => item.equipped),
  )
  const selectedStyles = Object.values(character.featureChoices || {}).flat()
  const wearsArmor = (character.equipment || []).some((item) => {
    const record = item.equipped ? findItem(item.ref) : null
    return record?.kind === 'armor' && record.category !== 'shields'
  })
  if (selectedStyles.includes('defense') && wearsArmor) armorClass += 1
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
  return applyStatisticPatch(
    { ac: armorClass },
    statisticPatch,
    { level: Math.max(1, level) },
  ).ac
}
