import { WEAPONS, WEAPON_PROPERTIES, MASTERY_RULES, getWeapon } from './dataAccess.js'
import { distanceTextToFeet, formatDistance } from './distance.js'

/** L'arma del catalogo da cui deriva un attacco (per id, o per nome negli attacchi salvati prima). */
export const attackWeapon = (attack) =>
  (attack.weaponId && getWeapon(attack.weaponId)) || WEAPONS.find((w) => w.name === attack.name) || null

/** Proprietà come elenco: "Lancio (gittata 6/18), Leggera" -> ["Lancio (gittata 6/18)", "Leggera"]. */
export const attackProperties = (attack) => {
  const out = []
  let depth = 0
  let current = ''
  for (const ch of attack.properties || '') {
    if (ch === '(') depth++
    if (ch === ')') depth = Math.max(0, depth - 1)
    if (ch === ',' && depth === 0) { out.push(current); current = '' } else current += ch
  }
  out.push(current)
  return out.map((p) => p.trim()).filter(Boolean)
}

/**
 * Maestria dell'attacco, con `active` = il personaggio può usarla.
 * Per un'arma del catalogo conta la scelta in `weaponMasteries`; per un attacco
 * personalizzato vale quanto impostato dall'utente.
 */
export const attackMastery = (attack, character) => {
  const rule = MASTERY_RULES.find((m) => m.id === attack.mastery)
  if (!rule) return null
  const weapon = attackWeapon(attack)
  const active = weapon ? (character.weaponMasteries || []).includes(weapon.id) : true
  return { ...rule, active }
}

// "A due mani" e "Due mani" sono la stessa proprietà: si confronta senza articolo iniziale.
const norm = (s) => s.toLowerCase().replace(/^a\s+/, '').trim()
const RULES = new Map(WEAPON_PROPERTIES.map((p) => [norm(p.name), p]))

// "gittata 24/96; freccia" -> "Gittata normale 24 m, lunga 96 m. Munizione: freccia"
const detailText = (detail, { unit, t, format }) => {
  if (!detail) return ''
  const meters = (n) => formatDistance(distanceTextToFeet(`${n.replace(',', '.')} metri`), unit)
  return detail.split(';').map((part) => {
    const text = part.trim()
    const range = text.match(/^gittata\s+([\d.,]+)\/([\d.,]+)$/i)
    if (range) return format(t('attacks.rangeDetail'), { normal: meters(range[1]), long: meters(range[2]) })
    if (/^\d+d\d+/i.test(text)) return format(t('attacks.versatileDetail'), { damage: text })
    return text.charAt(0).toUpperCase() + text.slice(1)
  }).filter(Boolean).join('. ')
}

/**
 * Le proprietà di un attacco come etichette. Quelle riconosciute hanno anche
 * `title` e `text` (descrizione) per essere consultate; le altre restano semplici etichette.
 */
export const propertyEntries = (attack, ctx) => attackProperties(attack).map((raw) => {
  const match = raw.match(/^(.*?)\s*\((.*)\)$/)
  const name = (match ? match[1] : raw).trim()
  const detail = match ? match[2].trim() : ''
  const rule = RULES.get(norm(name))
  // I danni a due mani sono un'informazione da avere a colpo d'occhio: restano nell'etichetta.
  const inLabel = /^\d+d\d+/i.test(detail) ? ` (${detail})` : ''
  if (!rule) return { key: raw, label: raw }
  return { key: raw, label: `${name}${inLabel}`, title: rule.name, text: rule.description || '', detail: detailText(detail, ctx) }
})
