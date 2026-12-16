import { reportEffectDiagnostic } from './effectDiagnostics.js'

const diagnosticContext = (context, resourceId) => ({
  source: context?.source ?? null,
  level: context?.level ?? null,
  resourceId: resourceId ?? null,
})

const reportResourceDiagnostic = (onDiagnostic, status, reason, context, resourceId, effect, message = null, extra = {}) =>
  reportEffectDiagnostic(onDiagnostic, {
    phase: 'resource-definition',
    status,
    reason,
    context: { ...diagnosticContext(context, resourceId), ...extra },
    effect,
    message,
  })

/** Converts legacy feature `uses` data into a resource grant, independent of static effects. */
export function normalizeUses(uses, context = {}, onDiagnostic) {
  if (!uses || typeof uses !== 'object' || Array.isArray(uses)) {
    if (uses != null) {
      reportResourceDiagnostic(onDiagnostic, 'ignored', 'invalid_uses', context, null, uses)
    }
    return null
  }

  const id = context.resourceId ?? context.featureId ?? context.id
  const source = typeof context.source === 'string' && context.source.trim()
    ? context.source.trim()
    : null
  const max = uses.max ?? uses.base
  const scalingFields = ['column', 'perLevel', 'abilityMod', 'byLevel']
    .filter((field) => uses[field] !== undefined)
  const recovery = uses.recovery ?? uses.recharge

  if (typeof id !== 'string' || !id.trim()) {
    reportResourceDiagnostic(onDiagnostic, 'ignored', 'invalid_resource_id', context, null, uses)
    return null
  }
  if (!source) {
    reportResourceDiagnostic(onDiagnostic, 'ignored', 'missing_resource_source', context, id, uses)
    return null
  }
  if (!Number.isInteger(max) || max < 1) {
    const reason = scalingFields.length ? 'resource_scaling_unsupported' : 'invalid_resource_max'
    reportResourceDiagnostic(onDiagnostic, 'ignored', reason, context, id, uses, null, { scalingFields })
    return null
  }
  if (typeof recovery !== 'string' || !recovery.trim()) {
    reportResourceDiagnostic(onDiagnostic, 'ignored', 'invalid_resource_recovery', context, id, uses)
    return null
  }

  const definition = {
    id: id.trim(),
    name: typeof context.name === 'string' && context.name.trim() ? context.name.trim() : id.trim(),
    max,
    recovery: recovery.trim(),
    source,
  }
  if (scalingFields.length || uses.rechargeByLevel !== undefined) {
    reportResourceDiagnostic(
      onDiagnostic,
      'ignored',
      'resource_scaling_unsupported',
      context,
      definition.id,
      definition,
      'La progressione della risorsa non è supportata; è stato mantenuto solo il massimo fisso',
      { scalingFields },
    )
  }
  reportResourceDiagnostic(onDiagnostic, 'normalized', null, context, definition.id, definition)
  return definition
}
