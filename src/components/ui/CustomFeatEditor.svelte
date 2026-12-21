<script>
  import Choice from './Choice.svelte'
  import { createEventDispatcher } from 'svelte'
  import { t } from '../../i18n/index.js'
  import { RULES as rules, ABILITIES, SPELL_LIST_IDS, SKILLS, TOOLS } from '../../lib/dataAccess.js'
  import { abilityName, skillName } from '../../i18n/index.js'
  import MultiSelectPicker from './MultiSelectPicker.svelte'
  import { markTakenTools } from '../wizard/wizardState.js'

  export let value
  export let spells = []
  export let template = false
  export let takenTools = new Set()

  const dispatch = createEventDispatcher()

  const weaponTypes = ['simple', 'martial', 'improvised']
  const armorTypes = ['light', 'medium', 'heavy', 'shields']
  const tools = TOOLS.flatMap((tool) => tool.variants?.length
    ? tool.variants.map((variant) => ({ value: `${tool.id}:${variant.id}`, label: `${tool.name} (${variant.name})` }))
    : [{ value: tool.id, label: tool.name }]).map(option => ({ ...option, reference: { type: 'tool', id: option.value.split(':')[0] } }))
  const languages = [...rules.languages.standard, ...rules.languages.rare].filter((language) => language !== rules.languages.common)
  const emit = (patch) => dispatch('change', { ...value, ...patch })
  const updateBenefits = (patch) => emit({ benefits: { ...value.benefits, ...patch } })
  const choiceFields = [
    ['skill', 'skills', SKILLS.length], ['language', 'languages', languages.length],
    ['expertise', 'expertise', SKILLS.length], ['tool', 'tools', tools.length],
    ['ability', 'abilityBonus', 1], ['weapon', 'weapons', weaponTypes.length],
    ['armor', 'armor', armorTypes.length], ['cantrip', 'cantrips', 99], ['spell', 'levelOneSpells', 99],
  ]
  function setCount(type, input) {
    const count = Math.trunc(input.valueAsNumber)
    if (!input.validity.valid || !Number.isInteger(count)) return
    const current = value.choices?.find(c => c.type === type)
    const choices = (value.choices ?? []).filter(c => c.type !== type)
    if (count) choices.push({ type, count, options: current?.options ?? 'any' })
    emit({ choices })
  }
  $: benefits = value.benefits ?? {}
  $: skillOptions = SKILLS.map(skill => ({ value: skill.id, label: skillName(skill.id) }))
  $: proficiencyGroups = [
    { key: 'skills', options: skillOptions },
    { key: 'expertise', options: skillOptions },
    { key: 'tools', options: markTakenTools(tools, takenTools, $t) },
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
    <legend>{$t('turn.limits')}</legend>
    <label>
      <span>{$t('turn.maxUses')}</span>
      <input type="number" min="0" max="99" inputmode="numeric" value={benefits.uses ?? 0}
        on:input={e => updateBenefits({ uses: Math.min(99, Math.max(0, Math.trunc(e.currentTarget.valueAsNumber || 0))) })} />
    </label>
    {#if benefits.uses}
      <Choice compact label={$t('features.rechargeOn')} value={benefits.recharge ?? 'long'}
        options={['long', 'short'].map(value => ({ value, label: $t('features.recharge_' + value) }))}
        on:change={e => updateBenefits({ recharge: e.detail })} />
    {/if}
    <span class="field-label">{$t('turn.showInCombat')}</span>
    <Choice compact label={$t('turn.showInCombat')} value={benefits.combat ?? ''}
      options={['', 'action', 'bonus', 'reaction'].map(value => ({ value, label: value ? $t('turn.' + value) : $t('customFeat.none') }))}
      on:change={e => updateBenefits({ combat: e.detail })} />
  </fieldset>

  {#if template}
    <fieldset>
      <legend>{$t('custom.category')}</legend>
      <Choice compact label={$t('custom.category')} value={value.category ?? 'origin'}
        options={['origin', 'general'].map(id => ({ value: id, label: $t('custom.' + id) }))}
        on:change={e => emit({ category: e.detail })} />
    </fieldset>
    <details class="benefit">
      <summary>{$t('custom.playerChoices')} <span>{value.choices?.length ?? 0}</span></summary>
      <p class="optional-hint">{$t('custom.countHint')}</p>
      {#each choiceFields as [type, key, limit]}
        {@const current = value.choices?.find(c => c.type === type)}
        <label class="quantity">
          <span>{$t('customFeat.' + key)}</span>
          <input type="number" min="0" required inputmode="numeric"
            disabled={type === 'ability' && !!benefits.ability}
            max={Array.isArray(current?.options) ? current.options.length : limit}
            value={current?.count ?? 0} on:input={e => setCount(type, e.currentTarget)} />
        </label>
      {/each}
    </details>
  {/if}
  <fieldset>
    <legend>{$t('customFeat.abilityBonus')}</legend>
    {#if template && value.choices?.some(c => c.type === 'ability')}
      <p class="optional-hint">{$t('custom.playerChoices')}</p>
    {:else}
    <Choice compact label={$t('customFeat.abilityBonus')} value={benefits.ability ?? ''}
      options={[{ value: '', label: $t('customFeat.none') }, ...ABILITIES.map(ability => ({ value: ability.id, label: abilityName(ability.id) }))]}
      on:change={event => updateBenefits({ ability: event.detail })} />
    {/if}
    {#if benefits.ability || (template && value.choices?.some(c => c.type === 'ability'))}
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
  .quantity { grid-template-columns: 1fr 74px; align-items: center; margin-top: 6px; }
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
