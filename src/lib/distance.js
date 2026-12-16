const DISTANCE_PATTERN = /(\d+(?:[.,]\d+)?)\s*(feet|foot|ft|piedi|piede|miles|mile|mi|meters|meter|metri|metro|m)\b/gi
const METERS_PER_FOOT = 0.3
const METERS_PER_MILE = 5280 * METERS_PER_FOOT

const toMeters = (amount, unit) => {
  if (['mi', 'mile', 'miles'].includes(unit)) return amount * METERS_PER_MILE
  if (['m', 'meter', 'meters', 'metro', 'metri'].includes(unit)) return amount
  return amount * METERS_PER_FOOT
}

const toFeet = (amount, unit) => {
  if (['mi', 'mile', 'miles'].includes(unit)) return amount * 5280
  if (['m', 'meter', 'meters', 'metro', 'metri'].includes(unit)) return amount / METERS_PER_FOOT
  return amount
}

const cleanNumber = value => Number(value.toFixed(1)).toString()

export const formatDistance = (value, unit = 'ft') => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const converted = unit === 'm' ? value * METERS_PER_FOOT : value
    return `${cleanNumber(converted)} ${unit}`
  }
  if (typeof value !== 'string' || !value) return value ?? ''
  return value.replace(DISTANCE_PATTERN, (match, rawAmount, rawUnit) => {
    const amount = Number(rawAmount.replace(',', '.'))
    const sourceUnit = rawUnit.toLowerCase()
    if (!Number.isFinite(amount)) return match
    const converted = unit === 'm' ? toMeters(amount, sourceUnit) : toFeet(amount, sourceUnit)
    return `${cleanNumber(converted)} ${unit}`
  })
}

// Valore numerico (senza unità) per i campi di input, nell'unità scelta per la visualizzazione.
export const feetToDistanceNumber = (feet, unit = 'ft') => {
  if (typeof feet !== 'number' || !Number.isFinite(feet)) return ''
  return Number((unit === 'm' ? feet * METERS_PER_FOOT : feet).toFixed(1))
}

export const distanceToFeet = (value, unit = 'ft') => {
  if (typeof value === 'string' && value.trim() === '') return null
  const amount = Number(value)
  if (!Number.isFinite(amount)) return null
  return unit === 'm' ? amount / METERS_PER_FOOT : amount
}

// Keep distances in feet in character data so changing the display unit never
// changes the underlying value. Text such as "Self (60 ft cone)" is preserved.
export const distanceTextToFeet = (value) => {
  if (typeof value !== 'string' || !value) return value ?? ''
  return value.replace(DISTANCE_PATTERN, (match, rawAmount, rawUnit) => {
    const amount = Number(rawAmount.replace(',', '.'))
    const sourceUnit = rawUnit.toLowerCase()
    if (!Number.isFinite(amount)) return match
    const feet = toFeet(amount, sourceUnit)
    return `${cleanNumber(feet)} ft`
  })
}
