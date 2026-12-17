<script>
  import Choice from './Choice.svelte'
  import { createEventDispatcher } from 'svelte'
  import { t } from '../../i18n/index.js'
  import { RULES as rules, ABILITIES, SPELL_LIST_IDS, SKILLS, TOOLS } from '../../lib/dataAccess.js'
  import { abilityName, skillName } from '../../i18n/index.js'
  import MultiSelectPicker from './MultiSelectPicker.svelte'

  export let value
  export let spells = []

  const dispatch = createEventDispatcher()

  const weaponTypes = ['simple', 'martial', 'improvised']
  const armorTypes = ['light', 'medium', 'heavy', 'shields']
  const tools = TOOLS.flatMap((tool) => tool.variants?.length
    ? tool.variants.map((variant) => ({ value: `${tool.id}:${variant.id}`, label: `${tool.name} (${variant.name})` }))
    : [{ value: tool.id, label: tool.name }]).map(option => ({ ...option, reference: { type: 'tool', id: option.value.split(':')[0] } }))
  const languages = [...rules.languages.standard, ...rules.languages.rare].filter((language) => language !== rules.languages.common)
  const emit = (patch) => dispatch('change', { ...value, ...patch })
  const updateBenefits = (patch) => emit({ benefits: { ...value.benefits, ...patch } })
  $: benefits = value.benefits ?? {}
  $: skillOptions = SKILLS.map(skill => ({ value: skill.id, label: skillName(skill.id) }))
  $: proficiencyGroups = [
    { key: 'skills', options: skillOptions },
    { key: 'expertise', options: skillOptions },
    { key: 'tools', options: tools },
    { key: 'languages', options: languages.map(value => ({ value, label: value })) },
    { key: 'weapons', options: weaponTypes.map(value => ({ value, label: $t('customFeat.weaponTypes.' + value) })) },
    { key: 'armor', options: armorTypes.map(value => ({ value, label: $t('customFeat.armorTypes.' + value) })) },
  ]
  $: magicCantrips = spells.filter((spell) => spell.level === 0 && spell.classes.includes(benefits.spellList))
  $: magicSpells = spells.filter((spell) => spell.level === 1 && spell.classes.includes(benefits.spellList))
</script>

<div class="custom-feat-editor">
  <p class="optional-hint">{$t('customFeat.optionalHint')}</p>
  <label>
    <span>{$t('features.nameLabel')}</span>
    <input value={value.name} on:input={(event) => emit({ name: event.currentTarget.value })} />
  </label>
  <label>
    <span>{$t('features.descriptionLabel')}</span>
    <textarea rows="3" value={value.description} on:input={(event) => emit({ description: event.currentTarget.value })}></textarea>
  </label>

  <fieldset>
    <legend>{$t('customFeat.abilityBonus')}</legend>
    <Choice compact label={$t('customFeat.abilityBonus')} value={benefits.ability ?? ''}
      options={[{ value: '', label: $t('customFeat.none') }, ...ABILITIES.map(ability => ({ value: ability.id, label: abilityName(ability.id) }))]}
      on:change={event => updateBenefits({ ability: event.detail })} />
    {#if benefits.ability}
      <span class="field-label">{$t('customFeat.increaseBy')}</span>
      <Choice compact label={$t('customFeat.increaseBy')} value={benefits.abilityAmount ?? 1}
        options={[1, 2].map(value => ({ value, label: '+' + value }))}
        on:change={event => updateBenefits({ abilityAmount: event.detail })} />
    {/if}
  </fieldset>

  {#each proficiencyGroups as group (group.key)}
    {@const selected = benefits[group.key] ?? []}
    {@const name = $t('customFeat.' + group.key)}
    <details class="benefit">
      <summary>{name} <span>{selected.length}</span></summary>
      <MultiSelectPicker compact label={name} options={group.options} value={selected} maxSelections={group.options.length}
        on:change={event => updateBenefits({ [group.key]: event.detail })} />
    </details>
  {/each}

  <fieldset>
    <legend>{$t('customFeat.magic')}</legend>
    <span class="field-label">{$t('customFeat.spellList')}</span>
    <Choice compact label={$t('customFeat.spellList')} value={benefits.spellList ?? ''}
      options={[{ value: '', label: $t('customFeat.none') }, ...SPELL_LIST_IDS.map(value => ({ value, label: $t('customFeat.spellLists.' + value) }))]}
      on:change={event => updateBenefits({ spellList: event.detail, cantrips: [], spells: [] })} />
    {#if benefits.spellList && !spells.length}
      <p class="empty" role="status">{$t('wizard.spellsLoading')}</p>
    {:else if benefits.spellList}
      <span class="field-label">{$t('customFeat.spellAbility')}</span>
      <Choice compact label={$t('customFeat.spellAbility')} value={benefits.spellAbility ?? ''}
        options={[{ value: '', label: $t('customFeat.none') }, ...['int', 'wis', 'cha'].map(value => ({ value, label: abilityName(value) }))]}
        on:change={event => updateBenefits({ spellAbility: event.detail })} />
      <div class="spell-picks">
        <div>
          <span class="field-label">{$t('customFeat.cantrips')}</span>
          <MultiSelectPicker compact label={$t('customFeat.cantrips')}
            options={magicCantrips.map((spell) => ({ value: spell.id, label: spell.name, reference: { type: 'spell', id: spell.id } }))}
            value={benefits.cantrips ?? []} maxSelections={magicCantrips.length}
            on:change={(event) => updateBenefits({ cantrips: event.detail })} />
        </div>
        <div>
          <span class="field-label">{$t('customFeat.levelOneSpells')}</span>
          <MultiSelectPicker compact label={$t('customFeat.levelOneSpells')}
            options={magicSpells.map((spell) => ({ value: spell.id, label: spell.name, reference: { type: 'spell', id: spell.id } }))}
            value={benefits.spells ?? []} maxSelections={magicSpells.length}
            on:change={(event) => updateBenefits({ spells: event.detail })} />
        </div>
      </div>
    {/if}
  </fieldset>

  <label>
    <span>{$t('customFeat.other')}</span>
    <textarea rows="3" value={benefits.other ?? ''} on:input={(event) => updateBenefits({ other: event.currentTarget.value })}></textarea>
  </label>
</div>

<style>
  .custom-feat-editor { display: grid; gap: 12px; }
  .optional-hint { margin: 0; color: var(--text-muted); font-size: 13px; }
  label, fieldset { display: grid; gap: 6px; min-width: 0; }
  label > span, legend, .field-label { color: var(--text-muted); font-size: 13px; font-weight: 600; }
  .benefit { min-width: 0; border: 1px solid var(--border); border-radius: var(--radius); padding: 0 10px; }
  .benefit[open] { padding-bottom: 10px; }
  summary { min-height: 46px; cursor: pointer; font-size: 14px; font-weight: 600; padding-block: 13px; }
  summary span { float: right; color: var(--accent); }
  fieldset { margin: 0; padding: 10px; border: 1px solid var(--border); border-radius: var(--radius); }
  legend { padding: 0 4px; }
  input, textarea { box-sizing: border-box; width: 100%; min-width: 0; }
  textarea { resize: vertical; }
  .spell-picks { display: grid; gap: 10px; }
  .spell-picks > div { display: grid; gap: 6px; }
  .empty { margin: 0; color: var(--text-muted); font-size: 13px; }
</style>
