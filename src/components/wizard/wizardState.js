import { STEPS, getSpellRequirements, pruneDraft, spellOptions, validateStep } from '../../lib/characterBuilder.js'

// Conserva le scelte ancora disponibili quando si torna indietro a modificare il livello.
export function updateProgression(draft, changes, spells) {
  const next = pruneDraft({ ...draft, ...changes })
  if (next.level !== draft.level) next.hpTotal = null
  const req = getSpellRequirements(next)
  if (req && (draft.spells.cantrips.length || draft.spells.prepared.length)) {
    const pool = spellOptions(next, spells)
    const keep = (ids, options, max) => ids.filter(id => options.some(option => option.id === id)).slice(0, max)
    next.spells = {
      cantrips: keep(draft.spells.cantrips, pool.cantrips, req.cantrips),
      prepared: keep(draft.spells.prepared, pool.leveled, req.prepared),
    }
  }
  return next
}

// I passi visitati si identificano per nome perché "spells" può apparire o sparire.
export function wizardState(draft, current, visited) {
  const magic = getSpellRequirements(draft)
  const steps = STEPS.filter(step => step !== 'spells' || magic)
  const index = steps.indexOf(current)
  const errors = Object.fromEntries(steps.map(step => [step, [...new Set(validateStep(draft, step))]]))
  const reachable = steps.filter((step, i) => i <= index || (
    visited.includes(step) && steps.slice(0, i).every(previous =>
      errors[previous].every(error => step === 'background' && error === 'skillConflict')
    )
  ))
  // Una scelta può invalidare un passo precedente (ad es. competenze duplicate).
  const issues = steps.slice(0, index + 1).flatMap(step => errors[step]
    .filter(code => step === current || !errors[current].includes(code))
    .map(code => ({ step, code })))
  // HP can be edited on the review step itself. Keep that step mounted while typing.
  const canPreview = ['species', 'class', 'background', 'abilities'].every(step =>
    errors[step].every(issue => issue === 'hpRolls' || issue === 'hpTotal'))
  return { steps, index, reachable, errors, issues, canPreview }
}

// Se il valore appartiene già a un'altra caratteristica, le passa il vecchio punteggio.
export function assignScore(scores, id, number) {
  const next = { ...scores }
  const owner = Object.keys(scores).find(key => scores[key] === number)
  if (owner && owner !== id) {
    if (scores[id] == null) delete next[owner]
    else next[owner] = scores[id]
  }
  if (number == null) delete next[id]
  else next[id] = number
  return next
}
