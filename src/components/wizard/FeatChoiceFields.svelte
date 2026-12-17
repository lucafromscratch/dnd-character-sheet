<script>
  import { createEventDispatcher } from 'svelte'
  import { t, abilityName, skillName } from '../../i18n/index.js'
  import { ABILITIES, SKILLS, TOOLS, SPELLS, findSpell, getClass } from '../../lib/dataAccess.js'
  import Choice from '../ui/Choice.svelte'
  import Multi from './Multi.svelte'
  import { featChoiceCount } from '../../lib/effectAdapter.js'

  export let feat
  export let selectionKey
  export let level = 1
  export let selections = {}
  export let skillProficiencies = []
  export let skillExpertise = []
  export let savingThrowProficiencies = []

  const dispatch = createEventDispatcher()

  const abilityIds = new Set(ABILITIES.map(({ id }) => id))
  const skillById = new Map(SKILLS.map((skill) => [skill.id, skill]))
  const toolOptions = TOOLS.flatMap((tool) => [
    { value: tool.id, label: tool.name, reference: { type: 'tool', id: tool.id } },
    ...(tool.variants ?? []).map((variant) => ({
      value: `${tool.id}:${variant.id}`,
      reference: { type: 'tool', id: tool.id },
      label: `${tool.name} (${variant.name})`,
    })),
  ])
  const toolById = new Map(toolOptions.map((option) => [option.value, option]))
  const choiceLabels = {
    ability: 'wizard.featChoiceAbility',
    skill: 'wizard.featChoiceSkill',
    skillOrTool: 'wizard.featChoiceSkillOrTool',
    expertise: 'wizard.featChoiceExpertise',
    tool: 'wizard.featChoiceTool',
    spell: 'wizard.featChoiceSpell',
    spellList: 'wizard.featChoiceSpellList',
    savingThrow: 'wizard.featChoiceSavingThrow',
    language: 'wizard.featChoiceLanguage',
  }
  const benefitSelections = (benefit) => {
    if (!benefit?.choice) return []
    const value = selections[benefit.choice]
    return Array.isArray(value) ? value : value == null ? [] : [value]
  }
  const featProficientSkills = () => {
    const selected = []
    for (const benefit of feat?.benefits ?? []) {
      if (benefit.type !== 'skillProficiency' && benefit.type !== 'skillProficiencyOrExpertise') continue
      if (benefit.choice) selected.push(...benefitSelections(benefit))
      else if (Array.isArray(benefit.values)) selected.push(...benefit.values)
      else if (typeof benefit.skill === 'string' || typeof benefit.target === 'string') {
        selected.push(benefit.skill ?? benefit.target)
      }
    }
    return selected
  }
  const providesSavingThrow = (choice) => choice.type === 'savingThrow' ||
    (choice.type === 'ability' && feat?.benefits?.some((benefit) =>
      benefit.type === 'grantSavingThrowProficiency' && benefit.choice === choice.id
    ))
  const allowsExpertiseForChoice = (choice) => feat?.benefits?.some((benefit) =>
    benefit.type === 'skillProficiencyOrExpertise' && benefit.choice === choice.id
  )
  const spellOptions = (choice) => SPELLS
    .filter((spell) => choice.level == null || spell.level === Number(choice.level))
    .filter((spell) => !Array.isArray(choice.schoolIds) || choice.schoolIds.includes(spell.schoolId))
    .filter((spell) => choice.ritual !== true || spell.ritual === true)
    .filter((spell) => {
      const classId = choice.spellListChoice ? selections[choice.spellListChoice] : null
      return !classId || spell.classes.includes(classId)
    })
    .map((spell) => ({ value: spell.id, label: spell.name, reference: { type: 'spell', id: spell.id } }))
  const baseOptions = (choice) => {
    if (choice.type === 'skillOrTool' && choice.options === 'any') {
      const proficient = new Set([...skillProficiencies, ...featProficientSkills()])
      return [
        ...SKILLS.map((skill) => ({
          value: `skill:${skill.id}`,
          label: `${$t('wizard.skill')}: ${skillName(skill.id)}`,
          disabled: proficient.has(skill.id),
        })),
        ...toolOptions.map((option) => ({ ...option, value: `tool:${option.value}`, label: `${$t('wizard.tool')}: ${option.label}` })),
      ]
    }
    if (choice.type === 'spell' && choice.options === 'any') return spellOptions(choice)
    if (choice.type === 'skill' || choice.type === 'expertise') {
      const proficiencies = new Set([...skillProficiencies, ...featProficientSkills()])
      const allowed = Array.isArray(choice.options) ? new Set(choice.options) : null
      return SKILLS.filter((skill) => !allowed || allowed.has(skill.id)).map((skill) => ({
        value: skill.id,
        label: skillName(skill.id),
        disabled: choice.type === 'expertise'
          ? (!proficiencies.has(skill.id) || skillExpertise.includes(skill.id))
          : choice.type === 'skill' && !allowsExpertiseForChoice(choice) && proficiencies.has(skill.id),
      }))
    }
    if (choice.type === 'tool' && choice.options === 'any') return toolOptions
    if (choice.type === 'ability' || choice.type === 'savingThrow') {
      return ABILITIES.map((ability) => ({
        value: ability.id,
        label: abilityName(ability.id),
        disabled: providesSavingThrow(choice) && savingThrowProficiencies.includes(ability.id),
      }))
    }
    if (!Array.isArray(choice.options)) return []
    return choice.options.map((value) => {
      const spell = choice.type === 'spell' ? findSpell(value) : null
      const spellList = choice.type === 'spellList' ? getClass(value) : null
      const skill = skillById.get(value)
      const tool = toolById.get(value)
      const label = spell?.name ?? spellList?.name ?? skill?.name ?? tool?.label ??
        (abilityIds.has(value) ? abilityName(value) : value.replaceAll('_', ' '))
      return {
        value,
        label,
        reference: spell ? { type: 'spell', id: spell.id } : tool?.reference,
        disabled: (choice.type === 'savingThrow' && savingThrowProficiencies.includes(value)) ||
          (choice.type === 'expertise' &&
            (!skillProficiencies.includes(value) || skillExpertise.includes(value))),
      }
    })
  }
  const update = (choice, value) => {
    dispatch('change', {
      selectionKey,
      selections: { ...selections, [choice.id]: value },
    })
  }
  const updateDuplicateSlot = (choice, index, value) => {
    const selected = Array.isArray(selections[choice.id]) ? [...selections[choice.id]] : []
    selected[index] = value
    update(choice, selected)
  }
</script>

{#if feat?.choices?.length}
  <div class="feat-choice-fields" data-issue={`featChoices:${feat.id}`}>
    <p>{feat.name}: {$t('wizard.featChoicePrompt')}</p>
    {#each feat.choices as choice (choice.id)}
      {@const count = featChoiceCount(choice, level)}
      {@const options = baseOptions(choice)}
      {@const label = $t(choiceLabels[choice.type] ?? 'wizard.featChoiceGeneric')}
      {#if choice.allowDuplicates === true}
        {#each Array.from({ length: count }, (_, index) => index) as index}
          <Choice compact label={`${label} ${index + 1}`}
            value={(Array.isArray(selections[choice.id]) ? selections[choice.id] : [])[index] ?? ''}
            {options}
            on:change={(event) => updateDuplicateSlot(choice, index, event.detail)} />
        {/each}
      {:else if count === 1}
        <Choice compact {label} value={selections[choice.id] ?? ''} {options}
          on:change={(event) => update(choice, event.detail)} />
      {:else}
        <Multi {label} {options}
          value={Array.isArray(selections[choice.id]) ? selections[choice.id] : []}
          max={count}
          on:change={(event) => update(choice, event.detail)} />
      {/if}
    {/each}
  </div>
{/if}

<style>
  .feat-choice-fields { display: grid; gap: 8px; }
  .feat-choice-fields p { margin: 0; color: var(--text-muted); font-size: 13px; }
</style>
