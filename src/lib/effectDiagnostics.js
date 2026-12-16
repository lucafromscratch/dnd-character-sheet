export const effectContext = (effect, extra = {}) => ({
  source: effect?.source ?? null,
  level: effect?.level ?? null,
  choiceId: effect?.choiceId ?? null,
  target: effect?.target ?? null,
  ...extra,
})

export const reportEffectDiagnostic = (
  onDiagnostic,
  { phase, status, reason = null, context = {}, effect = null, message = null },
) => {
  if (typeof onDiagnostic !== 'function') return
  onDiagnostic({
    phase,
    status,
    reason,
    context: context ?? {},
    effect,
    message,
  })
}
