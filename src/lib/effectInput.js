import { effectContext, reportEffectDiagnostic } from './effectDiagnostics.js'

export const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

export const withContext = (context = {}) => ({
  source: context.source ?? null,
  level: context.level ?? null,
  choiceId: context.choiceId ?? null,
})

export const reportUnconverted = (onUnconverted, onDiagnostic, field, value, context, reason = 'unconverted_input') => {
  const entry = {
    type: null,
    target: field,
    source: context?.source ?? null,
    status: 'not_converted',
    message: `Formato ${field} non convertito`,
    value,
  }
  if (typeof onUnconverted === 'function') onUnconverted(entry)
  else console.warn(entry.message, entry)
  reportEffectDiagnostic(onDiagnostic, {
    phase: 'normalize',
    status: 'ignored',
    reason,
    context: effectContext(context, { field, input: value }),
    effect: value,
    message: entry.message,
  })
}
