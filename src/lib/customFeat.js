import { v4 as uuidv4 } from 'uuid'
import { get } from 'svelte/store'
import { t, abilityName, skillName, toolName } from '../i18n/index.js'

export const createCustomFeat = () => ({
  id: uuidv4(),
  name: '',
  description: '',
  benefits: {
    ability: '',
    abilityAmount: 1,
    skills: [],
    expertise: [],
    tools: [],
    languages: [],
    weapons: [],
    armor: [],
    spellList: '',
    spellAbility: '',
    cantrips: [],
    spells: [],
    other: '',
  },
})

export const customFeatFields = (benefits = {}, spellCatalog = [], translate = get(t)) => {
  const fields = []
  const add = (key, values) => {
    if (values.length) fields.push({ label: translate('customFeat.' + key), value: values.join(', ') })
  }

  if (benefits.ability) add('abilityBonus', [`${abilityName(benefits.ability)} +${benefits.abilityAmount || 1}`])
  add('skills', (benefits.skills ?? []).map(skillName))
  add('expertise', (benefits.expertise ?? []).map(skillName))
  add('tools', (benefits.tools ?? []).map(toolName))
  add('languages', benefits.languages ?? [])
  add('weapons', (benefits.weapons ?? []).map((id) => translate(`customFeat.weaponTypes.${id}`)))
  add('armor', (benefits.armor ?? []).map((id) => translate(`customFeat.armorTypes.${id}`)))

  const spellNames = (ids = []) => ids.map((id) => spellCatalog.find((spell) => spell.id === id)?.name ?? id)
  const magic = [
    ...(benefits.spellAbility ? [`${translate('customFeat.spellAbility')}: ${abilityName(benefits.spellAbility)}`] : []),
    ...spellNames(benefits.cantrips),
    ...spellNames(benefits.spells),
  ]
  if (magic.length) {
    const list = benefits.spellList ? translate(`customFeat.spellLists.${benefits.spellList}`) : ''
    add('magic', [list ? `${list} — ${magic.join(', ')}` : magic.join(', ')])
  }
  if (benefits.other?.trim()) add('other', [benefits.other.trim()])

  return fields
}

export const customFeatSummary = (benefits, spellCatalog, _locale) =>
  customFeatFields(benefits, spellCatalog).map(({ label, value }) => label + ': ' + value)
