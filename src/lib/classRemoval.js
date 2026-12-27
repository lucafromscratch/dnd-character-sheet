import { getSubclass } from './dataAccess.js'
import { getProgression } from './creationDraft.js'
import { baseId } from './data/sourceIndex.js'

// Per un privilegio condiviso (es. Stile di combattimento), le fonti e le
// scelte seguono l'ordine di acquisizione, che può differire dall'ordine delle classi.
function remainingChoices(character, ownedBy) {
  const choices = { ...character.featureChoices }
  const grants = [...character.features, ...character.classes.flatMap(c => getProgression(c)?.features ?? [])]
  for (const [id, values] of Object.entries(choices)) {
    const sources = [...new Set(grants
      .filter(f => baseId(f.id) === baseId(id) && f.source && !f.custom && !f.customFeat)
      .map(f => f.source))]
    if (!sources.some(ownedBy)) continue
    if (sources.every(ownedBy)) delete choices[id]
    // Non perdere scelte di altre classi se una vecchia scheda è incompleta.
    else if (values.length === sources.length) choices[id] = values.filter((_, i) => !ownedBy(sources[i]))
  }
  return choices
}

/** Rimuove una classe con i suoi dadi vita e privilegi. I PF massimi restano invariati: si correggono a mano. */
export const removeClassPatch = (character, classId) => {
  const ownedBy = source => baseId(source) === 'class:' + baseId(classId) ||
    (source?.startsWith('subclass:') && getSubclass(source.slice(9))?.classId === baseId(classId))
  return {
    classes: character.classes.filter((c) => c.classId !== classId),
    hitDice: character.hitDice.filter((d) => baseId(d.classId) !== baseId(classId)),
    features: character.features.filter((f) => !ownedBy(f.source)),
    featureChoices: remainingChoices(character, ownedBy),
    abilityChoices: (character.abilityChoices ?? []).filter(choice => choice.classId !== classId),
  }
}
