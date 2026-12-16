<script>
  import { createEventDispatcher } from 'svelte'
  import { t } from '../../i18n/index.js'
  import { RULES as rules, ABILITIES, SPELL_LIST_IDS, SKILLS, TOOLS } from '../../lib/dataAccess.js'
  import { abilityName, skillName } from '../../i18n/index.js'
  import Multi from '../wizard/Multi.svelte'

  export let value
  export let spells = []

  const dispatch = createEventDispatcher()

  const weaponTypes = ['simple', 'martial', 'improvised']
  const armorTypes = ['light', 'medium', 'heavy', 'shields']
  const tools = TOOLS.flatMap((tool) => tool.variants?.length
    ? tool.variants.map((variant) => ({ value: `${tool.id}:${variant.id}`, label: `${tool.name} (${variant.name})` }))
    : [{ value: tool.id, label: tool.name }])
  const languages = [...rules.languages.standard, ...rules.languages.rare].filter((language) => language !== rules.languages.common)
  const emit = (patch) => dispatch('change', { ...value, ...patch })
  const updateBenefits = (patch) => emit({ benefits: { ...value.benefits, ...patch } })
  let spellQuery = ''
  const normalize = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

  $: benefits = value.benefits ?? {}
  $: matchesSpellQuery = (spell) => !spellQuery || normalize(spell.name).includes(normalize(spellQuery))
  $: magicCantrips = spells.filter((spell) => spell.level === 0 && spell.classes.includes(benefits.spellList) && matchesSpellQuery(spell))
  $: magicSpells = spells.filter((spell) => spell.level === 1 && spell.classes.includes(benefits.spellList) && matchesSpellQuery(spell))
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
    <select value={benefits.ability ?? ''} on:change={(event) => updateBenefits({ ability: event.currentTarget.value })}>
      <option value="">{$t('customFeat.none')}</option>
      {#each ABILITIES as ability}
        <option value={ability.id}>{abilityName(ability.id)}</option>
      {/each}
    </select>
    {#if benefits.ability}
      <label>
        <span>{$t('customFeat.increaseBy')}</span>
        <select value={benefits.abilityAmount ?? 1} on:change={(event) => updateBenefits({ abilityAmount: Number(event.currentTarget.value) })}>
          <option value="1">+1</option>
          <option value="2">+2</option>
        </select>
      </label>
    {/if}
  </fieldset>

  <fieldset>
    <legend>{$t('customFeat.skills')}</legend>
    <Multi label={$t('customFeat.skills')} options={SKILLS.map((skill) => ({ value: skill.id, label: skillName(skill.id) }))}
      value={benefits.skills ?? []} max={SKILLS.length} on:change={(event) => updateBenefits({ skills: event.detail })} />
  </fieldset>

  <fieldset>
    <legend>{$t('customFeat.expertise')}</legend>
    <Multi label={$t('customFeat.expertise')} options={SKILLS.map((skill) => ({ value: skill.id, label: skillName(skill.id) }))}
      value={benefits.expertise ?? []} max={SKILLS.length} on:change={(event) => updateBenefits({ expertise: event.detail })} />
  </fieldset>

  <fieldset>
    <legend>{$t('customFeat.tools')}</legend>
    <Multi label={$t('customFeat.tools')} options={tools} value={benefits.tools ?? []} max={tools.length}
      on:change={(event) => updateBenefits({ tools: event.detail })} />
  </fieldset>

  <fieldset>
    <legend>{$t('customFeat.languages')}</legend>
    <Multi label={$t('customFeat.languages')} options={languages.map((language) => ({ value: language, label: language }))}
      value={benefits.languages ?? []} max={languages.length} on:change={(event) => updateBenefits({ languages: event.detail })} />
  </fieldset>

  <fieldset>
    <legend>{$t('customFeat.weapons')}</legend>
    <Multi label={$t('customFeat.weapons')} options={weaponTypes.map((id) => ({ value: id, label: $t(`customFeat.weaponTypes.${id}`) }))}
      value={benefits.weapons ?? []} max={weaponTypes.length} on:change={(event) => updateBenefits({ weapons: event.detail })} />
  </fieldset>

  <fieldset>
    <legend>{$t('customFeat.armor')}</legend>
    <Multi label={$t('customFeat.armor')} options={armorTypes.map((id) => ({ value: id, label: $t(`customFeat.armorTypes.${id}`) }))}
      value={benefits.armor ?? []} max={armorTypes.length} on:change={(event) => updateBenefits({ armor: event.detail })} />
  </fieldset>

  <fieldset>
    <legend>{$t('customFeat.magic')}</legend>
    <label>
      <span>{$t('customFeat.spellList')}</span>
      <select value={benefits.spellList ?? ''} on:change={(event) => updateBenefits({ spellList: event.currentTarget.value, cantrips: [], spells: [] })}>
        <option value="">{$t('customFeat.none')}</option>
        {#each SPELL_LIST_IDS as list}<option value={list}>{$t(`customFeat.spellLists.${list}`)}</option>{/each}
      </select>
    </label>
    {#if benefits.spellList && !spells.length}
      <p class="empty" role="status">{$t('wizard.spellsLoading')}</p>
    {:else if benefits.spellList}
      <label>
        <span>{$t('customFeat.spellAbility')}</span>
        <select value={benefits.spellAbility ?? ''} on:change={(event) => updateBenefits({ spellAbility: event.currentTarget.value })}>
          <option value="">{$t('customFeat.none')}</option>
          {#each ABILITIES.filter((ability) => ['int', 'wis', 'cha'].includes(ability.id)) as ability}
            <option value={ability.id}>{abilityName(ability.id)}</option>
          {/each}
        </select>
      </label>
      <input type="search" value={spellQuery} on:input={(event) => spellQuery = event.currentTarget.value}
        placeholder={$t('customFeat.searchSpells')} aria-label={$t('customFeat.searchSpells')} />
      <div class="spell-picks">
        <div>
          <span class="field-label">{$t('customFeat.cantrips')}</span>
          <Multi label={$t('customFeat.cantrips')}
            options={magicCantrips.map((spell) => ({ value: spell.id, label: spell.name }))}
            value={benefits.cantrips ?? []} max={magicCantrips.length}
            on:change={(event) => updateBenefits({ cantrips: event.detail })} />
        </div>
        <div>
          <span class="field-label">{$t('customFeat.levelOneSpells')}</span>
          <Multi label={$t('customFeat.levelOneSpells')}
            options={magicSpells.map((spell) => ({ value: spell.id, label: spell.name }))}
            value={benefits.spells ?? []} max={magicSpells.length}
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
  fieldset { margin: 0; padding: 10px; border: 1px solid var(--border); border-radius: var(--radius); }
  legend { padding: 0 4px; }
  input, textarea, select { box-sizing: border-box; width: 100%; min-width: 0; }
  textarea { resize: vertical; }
  .spell-picks { display: grid; gap: 10px; }
  .spell-picks > div { display: grid; gap: 6px; }
  .empty { margin: 0; color: var(--text-muted); font-size: 13px; }
</style>
