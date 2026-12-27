import { baseId } from './data/sourceIndex.js'

export const damageTypes = ['acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic',
  'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder']
export const physical = ['bludgeoning', 'piercing', 'slashing']
export const conditionTypes = ['prone', 'poisoned', 'frightened', 'restrained', 'paralyzed', 'incapacitated',
  'blinded', 'charmed', 'grappled', 'deafened', 'invisible', 'petrified', 'unconscious', 'stunned']
export const damageLists = ['resistances', 'vulnerabilities', 'immunities']

const translations = {
  acido: 'acid', contundente: 'bludgeoning', freddo: 'cold', fuoco: 'fire', forza: 'force',
  fulmine: 'lightning', necrotico: 'necrotic', perforante: 'piercing', veleno: 'poison',
  psichico: 'psychic', radioso: 'radiant', tagliente: 'slashing', tuono: 'thunder',
}
export function normalizeType(input) {
  const name = String(input ?? '').trim().toLowerCase()
  if (damageTypes.includes(name)) return name
  return Object.hasOwn(translations, name) ? translations[name] : ''
}

const ancestry = {
  blue: 'lightning', bronze: 'lightning', black: 'acid', copper: 'acid', brass: 'fire',
  red: 'fire', gold: 'fire', white: 'cold', silver: 'cold', green: 'poison',
}
const legacy = { abyssal: 'poison', chthonic: 'necrotic', infernal: 'fire' }

export function sheetDefenses(c) {
  const species = baseId(c.speciesId)
  const choice = id => baseId(String(Object.entries(c.speciesChoices ?? {}).find(([k]) => baseId(k) === id)?.[1] ?? ''))
  const natural = species === 'dwarf' ? 'poison' : species === 'dragonborn'
    ? ancestry[choice('dragonborn__draconic_ancestry')] : species === 'tiefling'
      ? legacy[choice('tiefling__fiendish_legacy')] : ''
  const defenses = {}
  for (const key of damageLists) {
    const list = Array.isArray(c[key]) ? c[key] : []
    defenses[key] = [...new Set([...list, ...(key === 'resistances' ? [natural] : [])].map(normalizeType).filter(Boolean))]
  }
  defenses.conditionImmunities = conditionTypes.filter(k => Array.isArray(c.conditionImmunities) && c.conditionImmunities.includes(k))
  return defenses
}

export const conditionImmune = (p, key) => !!(p?.conditionImmunities?.includes(key) ||
  (key === 'poisoned' && p?.effects?.some(e => e.key === 'petrified')))

// Resolve each damage type once, after saves and reactions. A mixed hit
// still consumes temporary HP and checks concentration only once.
export function damageParts(target, parts) {
  const sums = new Map()
  for (const part of parts) {
    const type = normalizeType(part.type)
    sums.set(type, (sums.get(type) ?? 0) + Math.max(0, Math.floor(part.amount)))
  }
  const details = []
  let damage = 0
  for (const [type, raw] of sums) {
    let amount = raw
    const modifiers = []
    if (type && target.immunities?.includes(type)) {
      modifiers.push('immunities')
      amount = 0
    } else if (type) {
      if (target.resistances?.includes(type) || target.effects?.some(e => e.key === 'petrified' || e.resists?.includes(type))) {
        amount = Math.floor(amount / 2)
        modifiers.push('resistances')
      }
      if (target.vulnerabilities?.includes(type)) {
        amount *= 2
        modifiers.push('vulnerabilities')
      }
    }
    damage += amount
    if (type) details.push({ type, raw, amount, modifiers })
  }
  return { damage, details }
}
export const damageOf = (p, amount, type) => damageParts(p, [{ amount, type }])

export const spellDamage = {
  fire_bolt: 'fire', ray_of_frost: 'cold', poison_spray: 'poison', chill_touch: 'necrotic',
  shocking_grasp: 'lightning', starry_wisp: 'radiant', eldritch_blast: 'force', sacred_flame: 'radiant',
  acid_splash: 'acid', vicious_mockery: 'psychic', guiding_bolt: 'radiant', ray_of_sickness: 'poison',
  inflict_wounds: 'necrotic', magic_missile: 'force', scorching_ray: 'fire', burning_hands: 'fire',
  thunderwave: 'thunder', shatter: 'thunder', fireball: 'fire', lightning_bolt: 'lightning',
  cone_of_cold: 'cold', blight: 'necrotic', disintegrate: 'force', circle_of_death: 'necrotic',
  finger_of_death: 'necrotic', mind_spike: 'psychic', dissonant_whispers: 'psychic', hellish_rebuke: 'fire',
}
