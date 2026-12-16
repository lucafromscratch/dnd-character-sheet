import { findSpell } from './dataAccess.js'
import { distanceTextToFeet, formatDistance } from './distance.js'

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
