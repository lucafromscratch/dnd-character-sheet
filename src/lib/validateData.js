// Controlla i riferimenti incrociati tra i file in src/data. Usato dai test e, in sviluppo, all'avvio.
import {
  CLASSES, SUBCLASSES, SPECIES, BACKGROUNDS, SKILLS, FEATS, WEAPONS, MASTERY_RULES,
  findFeature, findSubclassFeature, findTrait, getTool,
} from './dataAccess.js'

export function validateGameData() {
  const errors = []
  const skillIds = new Set(SKILLS.map((s) => s.id))
  const featIds = new Set(FEATS.map((f) => f.id))
  const masteryIds = new Set(MASTERY_RULES.map((m) => m.id))

  for (const cls of CLASSES) {
    cls.levels.forEach((lvl) => lvl.features.forEach((fid) => {
      if (!findFeature(fid)) errors.push(`classe ${cls.id} liv. ${lvl.level}: privilegio sconosciuto "${fid}"`)
    }))
    cls.skillChoices.options.forEach((s) => { if (!skillIds.has(s)) errors.push(`classe ${cls.id}: abilità sconosciuta "${s}"`) })
    cls.toolProficiencies.forEach((t) => { if (!getTool(t)) errors.push(`classe ${cls.id}: strumento sconosciuto "${t}"`) })
    if (cls.levels.length !== 20) errors.push(`classe ${cls.id}: attesi 20 livelli, trovati ${cls.levels.length}`)
    if (cls.spellcasting && !cls.levels.every((l) => l.spellSlots || l.pactSlots)) errors.push(`classe ${cls.id}: livelli senza slot di incantesimo`)
  }
  for (const sub of SUBCLASSES) {
    if (!CLASSES.some((c) => c.id === sub.classId)) errors.push(`sottoclasse ${sub.id}: classe sconosciuta "${sub.classId}"`)
    sub.levels.forEach((lvl) => lvl.features.forEach((fid) => {
      if (!findSubclassFeature(fid)) errors.push(`sottoclasse ${sub.id} liv. ${lvl.level}: privilegio sconosciuto "${fid}"`)
    }))
  }
  for (const sp of SPECIES) sp.traits.forEach((tid) => { if (!findTrait(tid)) errors.push(`specie ${sp.id}: tratto sconosciuto "${typeof tid === 'object' ? tid.id : tid}"`) })
  for (const bg of BACKGROUNDS) {
    bg.skillProficiencies.forEach((s) => { if (!skillIds.has(s)) errors.push(`background ${bg.id}: abilità sconosciuta "${s}"`) })
    if (!featIds.has(bg.feat)) errors.push(`background ${bg.id}: talento sconosciuto "${bg.feat}"`)
    if (bg.toolProficiency?.id && !getTool(bg.toolProficiency.id)) errors.push(`background ${bg.id}: strumento sconosciuto`)
  }
  for (const w of WEAPONS) if (!masteryIds.has(w.mastery)) errors.push(`arma ${w.id}: padronanza sconosciuta "${w.mastery}"`)
  return errors
}
