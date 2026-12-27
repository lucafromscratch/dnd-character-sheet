// A formula is a sum of signed integers and dice. Never evaluate text from
// the sheet or a package as code, and bound expansion before allocating dice.
export const dieSizes = [4, 6, 8, 10, 12, 20, 100]
export const rollDie = (sides, random = Math.random) => Math.floor(random() * sides) + 1
export const naturalCritical = (natural, threshold = 20) => natural >= threshold

export function parseDice(value) {
  const input = String(value ?? '').trim().toLowerCase().replaceAll('−', '-')
  if (!input || input.length > 180 || /\d\s+\d/.test(input)) return null
  const source = input.replace(/\s/g, '')
  const terms = []
  const token = /([+-]?)(?:(\d*)d(\d+)|(\d+))/y
  let offset = 0
  while (offset < source.length) {
    const match = token.exec(source)
    if (!match || (offset && !match[1])) return null
    const [, sign, count, sides, fixed] = match
    const n = fixed == null ? Number(count || 1) : Number(fixed)
    if (fixed == null ? n < 1 || n > 100 || +sides < 2 || +sides > 1000 : n > 100000) return null
    terms.push({ sign: sign === '-' ? -1 : 1, n, sides: Number(sides || 0) })
    offset = token.lastIndex
  }
  return terms
}

function expression(parts) {
  return parts.map(({ sign, value }, i) => (sign < 0 ? (i ? ' − ' : '−') : i ? ' + ' : '') + value).join('')
}

export function prepareRoll({ formula, extra = '', bonus = 0, mode = 'normal', critical = false, damage = false, minimum = 0 }) {
  const base = parseDice(formula)
  const additions = extra.trim() ? parseDice(extra) : []
  if (!base || !additions || !Number.isSafeInteger(bonus)) return null
  const pair = mode === 'advantage' || mode === 'disadvantage'
  if (pair && (critical || base[0].sides !== 20 || base[0].n !== 1 || base[0].sign !== 1)) return null
  const terms = [...base, ...additions]
  if (bonus) terms.push({ sign: Math.sign(bonus), n: Math.abs(bonus), sides: 0 })
  const dice = []
  const parts = []
  let fixed = 0
  for (const { sign, n, sides } of terms) {
    if (!sides) {
      fixed += sign * n
      parts.push({ sign, value: n })
      continue
    }
    const count = n * (critical ? 2 : 1) + Number(pair && !dice.length)
    if (dice.length + count > 100) return null
    parts.push({ sign, value: count + 'd' + sides })
    for (let i = 0; i < count; i++) dice.push({ sides, sign })
  }
  return { dice, fixed, mode, pair, critical, damage, minimum, formula: expression(parts) }
}

export function validFaces(plan, faces) {
  return !!plan && plan.dice.length === faces.length && plan.dice.every(({ sides }, i) =>
    Number.isInteger(faces[i]) && faces[i] > 0 && faces[i] <= sides)
}

// Digital and physical dice use exactly the same scoring path. A discarded
// d20 never contributes to the total or identifies a critical hit.
export function resolveRoll(plan, manual = null, random = Math.random) {
  if (!plan) return null
  const faces = manual ?? plan.dice.map(d => rollDie(d.sides, random))
  if (!validFaces(plan, faces)) return null
  const useSecond = plan.pair && (plan.mode === 'advantage' ? faces[1] > faces[0] : faces[1] < faces[0])
  const discard = plan.pair ? Number(!useSecond) : -1
  const dice = plan.dice.map((die, i) => ({ ...die, value: faces[i], discarded: discard === i }))
  const parts = dice.filter(d => !d.discarded).map(d => ({ ...d }))
  const natural = parts[0]?.sides === 20 ? parts[0].value : null
  if (natural && plan.minimum) parts[0].value = Math.max(natural, plan.minimum)
  if (plan.fixed || !parts.length) parts.push({ sign: plan.fixed < 0 ? -1 : 1, value: Math.abs(plan.fixed) })
  const sum = parts.reduce((total, d) => total + d.sign * d.value, 0)
  return {
    dice, natural, total: plan.damage ? Math.max(0, sum) : sum,
    calculation: expression(parts), clamped: plan.damage && sum < 0,
    formula: plan.formula, mode: plan.mode, critical: plan.critical,
  }
}
