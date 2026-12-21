import { WEAPONS, WEAPON_PROPERTIES, getRecord, getWeapon } from './dataAccess.js'
import { baseId } from './data/sourceIndex.js'
import { distanceTextToFeet, formatDistance } from './distance.js'

/** L'arma del catalogo da cui deriva un attacco (per id, o per nome negli attacchi salvati prima). */
export const attackWeapon = (attack) =>
  attack.custom ? null : attack.weaponId ? getWeapon(attack.weaponId) : WEAPONS.find((w) => w.name === attack.name) || null

const weaponIcons = {
  shortbow: 'bow', longbow: 'bow', light_crossbow: 'crossbow', heavy_crossbow: 'crossbow', hand_crossbow: 'crossbow',
  handaxe: 'axe', greataxe: 'axe', battleaxe: 'axe', halberd: 'axe',
  light_hammer: 'hammer', warhammer: 'hammer', maul: 'hammer', war_pick: 'hammer', mace: 'hammer',
  spear: 'spear', trident: 'spear', pike: 'spear', lance: 'spear', javelin: 'spear', glaive: 'spear',
  dagger: 'dagger', quarterstaff: 'staff',
}

// Anche le copie personalizzate ereditano il simbolo dell’arma originale.
export function attackIcon(attack) {
  const weapon = attackWeapon(attack) ?? getWeapon(attack.baseWeaponId)
  const id = baseId(weapon?.id ?? attack.baseWeaponId ?? attack.weaponId)
  return weaponIcons[id] ?? (weapon?.kind === 'ranged' ? 'target' : 'sword')
}

// Mostra insieme le due gittate senza usare le note personali per i dati dell'arma.
// Conserva una gittata impostata esplicitamente su un attacco personalizzato.
export function attackDetails(attack, unit) {
  let range = formatDistance(attack.range, unit)
  let notes = formatDistance(attack.notes, unit)
  const properties = (attack.properties ?? '').trim().replace(
    /gittata\s+([\d.,]+)\/([\d.,]+)/i,
    (_, normal, long) => {
      const shortRange = formatDistance(normal + ' m', unit)
      const longRange = formatDistance(long + ' m', unit)
      const pair = shortRange.split(' ')[0] + '/' + longRange
      if (range !== shortRange) return 'gittata ' + pair
      range = pair
      if (notes === 'Gittata lunga ' + longRange) notes = ''
      return ''
    },
  ).replace(/\s*\(\)/g, '').replace(/\(;\s*/g, '(')
  return { range, properties, notes }
}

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
  const weapon = attackWeapon(attack)
  const rule = getRecord('masteryRules', attack.mastery ?? weapon?.mastery)
  if (!rule) return null
  const training = weapon?.id ?? attack.weaponId ?? attack.baseWeaponId
  const active = training ? (character.weaponMasteries || []).some(id => baseId(id) === baseId(training)) : true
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
  return { key: raw, reference: { type: 'rule', id: 'property-' + rule.id }, label: `${name}${inLabel}`, title: rule.name, text: rule.description || '', detail: detailText(detail, ctx) }
})
