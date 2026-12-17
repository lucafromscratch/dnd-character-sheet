import { findSpell, getTrait } from './dataAccess.js'
import { distanceTextToFeet, formatDistance } from './distance.js'

// I cataloghi SRD rappresentano la gittata aggiuntiva come beneficio testuale.
export function visionRange(grant) {
  const match = grant.text?.match(/^(?:scurovisione|darkvision)\s*:?\s*(\d+(?:[.,]\d+)?)\s*(?:m|metri)\.?$/i)
  return match ? Number(match[1].replace(',', '.')) : null
}

// Alcuni cataloghi espongono la scelta direttamente, altri tra i benefici.
export const lineageSpellChoice = option => option?.spellChoice ?? option?.grants?.find(grant => grant.spellChoice)?.spellChoice

// La scheda di specie espone già la velocità finale. Nella tabella del
// lignaggio è più utile indicare quanto movimento aggiunge la scelta.
export function optionGrants(option, species, { wizard = false } = {}) {
  const grants = option?.grants ?? []
  if (!species) return grants
  return grants.flatMap(grant => {
    if (wizard && (grant.spellChoice || visionRange(grant))) return []
    if (option.speed && /^(velocità|speed) /i.test(grant.text)) {
      if (wizard || option.speed === species.speed) return []
      return [{ level: grant.level, speedChange: option.speed - species.speed }]
    }
    return [grant]
  })
}

export function speciesBenefits(species, choices = {}, level = Infinity) {
  const traits = (species?.traits ?? []).map(getTrait).filter(trait => !trait.level || trait.level <= level)
  let speed = species?.speed
  let range
  for (const trait of traits) {
    if (trait.choice?.type !== 'option') continue
    const option = trait.choice.options.find(item => item.id === choices[trait.id])
    if (option?.speed) speed = option.speed
    for (const grant of option?.grants ?? []) {
      if (!grant.level || grant.level <= level) range = visionRange(grant) ?? range
    }
  }
  return {
    speed,
    traits: traits.map(trait => trait.id === 'darkvision' && range
      ? getTrait({ ...trait, range }) : trait),
  }
}

const capitalize = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s)

// Riassunto "a; b; c" -> una voce per ogni cosa ottenuta (usato se l'opzione non ha `grants`).
const fromSummary = (summary = '') => summary.split(';').map((x) => x.trim()).filter(Boolean).map((x) => ({ title: capitalize(x) }))

const spellDetails = (spell, grant, { t, format, unit, includeDescription = true }) => {
  const school = spell.school
  const levelLabel = spell.level === 0 ? t('spells.cantrip') : `${spell.level}°`
  const first = [
    grant.level ? format(t('wizard.fromCharacterLevel'), { level: grant.level }) : '',
    levelLabel,
    school,
    spell.concentration ? t('wizard.concentration') : '',
    spell.ritual ? t('wizard.ritual') : '',
  ].filter(Boolean).join(' · ')
  // Alcuni tempi di lancio sono lunghe condizioni ("reazione, che l'incantatore..."): qui basta la prima parte.
  const cast = spell.castingTime.split(',')[0].trim()
  const range = formatDistance(distanceTextToFeet(spell.range), unit)
  const second = [
    `${t('spells.fieldCastingTime')}: ${cast}`,
    `${t('spells.fieldRange')}: ${range}`,
    `${t('spells.fieldDuration')}: ${spell.duration}`,
  ].join(' · ')
  return [first, second, includeDescription ? spell.description : ''].filter(Boolean).join('\n\n')
}

/**
 * Le "cose che ottieni" scegliendo un'opzione di specie, come voci { title, text? }.
 * Per ogni incantesimo: nome (con eventuale nota tra parentesi, es. "sempre preparato")
 * e sotto la scheda tecnica presa dai dati del manuale.
 * `spellsById` può essere vuoto finché il catalogo non è caricato.
 */
export function grantItems(option, spellsById, ctx) {
  if (!option) return []
  if (!option.grants) return fromSummary(option.summary)
  return option.grants.map((grant) => {
    if (grant.spellChoice) return null
    if (!grant.spell) return { title: capitalize(grant.text) }
    const spell = spellsById[grant.spell]
    const name = spell?.name ?? findSpell(grant.spell)?.name ?? grant.spell
    const title = grant.note ? `${name} (${grant.note})` : name
    return {
      title,
      reference: { type: 'spell', id: grant.spell },
      ...(spell ? { text: spellDetails(spell, grant, ctx) } : {}),
    }
  }).filter(Boolean)
}
