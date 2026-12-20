import { SPELLS } from '../../src/lib/dataAccess.js'
import { buildCharacter, createDraft } from '../../src/lib/characterBuilder.js'
import { normalizeCharacter } from '../../src/lib/characterModel.js'
import { createCustomFeat } from '../../src/lib/customFeat.js'

export const mastery = {
  subclassId: 'battle_master',
  maneuvers: ['bait_and_switch', 'sweeping_attack', 'riposte'],
  profChoices: { battle_master__student_of_war: { skill: 'perception', tool: 'smiths_tools' } },
}

export const sentinel = (ability = 'str') => ({
  asi: { 4: { choice: 'feat', feat: 'sentinel' } },
  featChoices: { 'asi:4:sentinel': { ability } },
})

export function gnomeDraft(level = 4) {
  const feat = createCustomFeat()
  feat.id = 'test-persona-di-mondo'
  feat.name = 'Persona di mondo'
  feat.description = 'Informazioni pratiche su un bioma o una regione.'
  Object.assign(feat.benefits, {
    skills: ['nature', 'survival', 'animal_handling'], languages: ['Elfico'],
    uses: 1, recharge: 'long',
  })
  return {
    ...createDraft(), name: 'Gnomo di prova', level,
    speciesId: 'gnome', speciesChoices: { gnome__gnomish_lineage: 'forest_gnome' },
    speciesSpellcastingAbility: 'wis', languages: ['Gnomesco', 'Nanico'],
    classId: 'fighter', classSkills: ['acrobatics', 'athletics'], equipment: 'b',
    masteries: ['scimitar', 'warhammer', 'longbow', 'shortsword'].slice(0, level < 4 ? 3 : 4),
    styles: { fighting_style: 'protection' },
    backgroundId: 'artisan', bgTool: 'tinkers_tools', bgAbility: { mode: 'plus1x3' },
    useCustomFeat: true, customFeat: feat,
    abilityMethod: 'manual', manual: { str: 15, dex: 15, con: 14, int: 9, wis: 13, cha: 11 },
    ...(level >= 3 && mastery), ...(level >= 4 && sentinel()),
    hpRolls: [7, 8, 7].slice(0, level - 1),
  }
}

export const gnome = (draft = gnomeDraft()) =>
  normalizeCharacter(buildCharacter(draft, SPELLS, { strictFeatChoices: true }))
