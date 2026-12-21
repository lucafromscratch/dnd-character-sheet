// A snapshot of the cast survives editing the spell list, turns and reloads.
// Each source of damage has its own check, including damage absorbed by temp HP.
export const requiresConcentration = spell => spell?.concentration === true ||
  /^(concentrazione|concentration)\b/i.test(String(spell?.duration ?? '').trim())

export function normalizeConcentration(value) {
  if (!value || typeof value.name !== 'string' || !value.name.trim()) return null
  return {
    id: typeof value.id === 'string' ? value.id : '',
    name: value.name.trim(),
    checks: Array.isArray(value.checks) ? value.checks.filter(n => Number.isSafeInteger(n) && n > 0) : [],
  }
}

export const concentrationDC = damage => Math.min(30, Math.max(10, Math.floor(damage / 2)))

export function concentrationAfterDamage(c, damage, hp) {
  if (!c.concentration) return {}
  if (!hp.current) return { concentration: null }
  return { concentration: { ...c.concentration, checks: [...c.concentration.checks, damage] } }
}

export function resolveConcentration(effect, maintained) {
  if (!effect || typeof maintained !== 'boolean') return null
  if (!maintained) return { concentration: null }
  if (!effect.checks.length) return null
  return { concentration: { ...effect, checks: effect.checks.slice(1) } }
}
