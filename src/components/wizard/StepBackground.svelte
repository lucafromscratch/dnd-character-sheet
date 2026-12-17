<script>
  import { createEventDispatcher } from 'svelte'
  import { t, format, skillName, abilityName, toolName } from '../../i18n/index.js'
  import { RULES as rules, BACKGROUNDS, getBackground, getFeat, getTool } from '../../lib/dataAccess.js'
  import { LANGUAGE_COUNT, toolChoiceOptions, skillConflicts, featChoiceState } from '../../lib/characterBuilder.js'
  import Choice from './Choice.svelte'
  import Multi from './Multi.svelte'
  import Section from './Section.svelte'
  import ManualInfoButton from '../ui/ManualInfoButton.svelte'
  import FeatChoiceFields from './FeatChoiceFields.svelte'
  import CustomFeatEditor from '../ui/CustomFeatEditor.svelte'
  import { createCustomFeat } from '../../lib/customFeat.js'

  export let draft
  export let spells = []
  const dispatch = createEventDispatcher()

  $: bg = getBackground(draft.backgroundId)
  $: feat = bg ? getFeat(bg.feat) : null
  $: variant = feat?.variants?.find((v) => v.id === bg?.featChoice)
  $: featLabel = feat ? `${feat.name}${variant ? ` (${variant.name})` : ''}` : ''
  $: featCantripOpts = !draft.useCustomFeat && feat?.id === 'magic_initiate' && variant
    ? spells.filter((spell) => spell.level === 0 && spell.classes.includes(variant.id))
      .map((spell) => ({ value: spell.id, label: spell.name, hint: spell.school, reference: { type: 'spell', id: spell.id } }))
    : []
  $: featSpellOpts = !draft.useCustomFeat && feat?.id === 'magic_initiate' && variant
    ? spells.filter((spell) => spell.level === 1 && spell.classes.includes(variant.id))
      .map((spell) => ({ value: spell.id, label: spell.name, hint: spell.school, reference: { type: 'spell', id: spell.id } }))
    : []
  $: tp = bg?.toolProficiency
  const withToolReferences = (options) => options.map((option) => ({
    ...option,
    reference: { type: 'tool', id: option.value.split(':')[0] },
  }))
  $: toolOpts = tp?.choice ? withToolReferences(toolChoiceOptions(['artisan'])) : tp?.variant ? withToolReferences(toolChoiceOptions([tp.id])) : []
  $: conflicts = skillConflicts(draft)
  $: abilityOpts = (bg?.abilityScoreOptions ?? []).map((id) => ({ value: id, label: abilityName(id) }))
  $: spellAbilityOpts = ['int', 'wis', 'cha'].map((id) => ({ value: id, label: abilityName(id) }))
  $: languageOpts = rules.languages.standard.filter((l) => l !== rules.languages.common).map((l) => ({ value: l, label: l }))

  const pickBackground = (id) => {
    if (id === draft.backgroundId) return
    draft = { ...draft, backgroundId: id, bgAbility: { mode: 'plus2plus1', plus2: '', plus1: '' }, bgTool: '', bgEquipment: 'a', bgSpells: { cantrips: [], spell: '', ability: '' } }
  }
  const setBonus = (patch) => { draft = { ...draft, bgAbility: { ...draft.bgAbility, ...patch } } }
  const itemsText = (option) => [...(option.items ?? []).map((i) => `${i.quantity > 1 ? i.quantity + ' ' : ''}${i.name}`), `${option.gold} ${$t('inventory.coin.gp')}`].join(', ')
  const setFeatSource = (source) => {
    draft = {
      ...draft,
      useCustomFeat: source === 'custom',
      customFeat: source === 'custom' ? draft.customFeat ?? createCustomFeat() : draft.customFeat,
    }
  }
</script>

<div class="step">
  <Choice collapsible issue="background" heading={$t('wizard.chooseBackground')}
    label={$t('wizard.background')} value={draft.backgroundId}
    options={BACKGROUNDS.map((b) => ({ value: b.id, label: b.name, hint: b.skillProficiencies.map(skillName).join(' · '), reference: { type: 'background', id: b.id } }))}
    on:change={(e) => pickBackground(e.detail)}
    on:manualLookup={(event) => dispatch('manualLookup', event.detail)}
  />

  {#if bg}
    <div class="origin-grid">
      <div class="column">
        <Section title={bg.name}>
          <dl class="facts">
            <dt>{$t('wizard.skills')}</dt><dd>{bg.skillProficiencies.map(skillName).join(', ')}</dd>
            <dt>{$t('wizard.tool')}</dt>
            <dd class="feat-name">
              {tp.id && !tp.variant ? toolName(tp.id) : tp.variant ? getTool(tp.id).name : $t('wizard.artisanTool')}
              {#if tp.id}
                <ManualInfoButton reference={{ type: 'tool', id: tp.id }} label={format($t('wizard.consultManualEntry'), { name: toolName(tp.id) })}
                  on:manualLookup={(event) => dispatch('manualLookup', event.detail)} />
              {/if}
            </dd>
            <dt>{$t('wizard.originFeat')}</dt>
            <dd class="feat-name">
              <span>{draft.useCustomFeat ? (draft.customFeat?.name?.trim() || $t('customFeat.defaultName')) : featLabel}</span>
              {#if !draft.useCustomFeat}
                <ManualInfoButton reference={{ type: 'feat', id: feat.id }} label={format($t('wizard.consultManualEntry'), { name: feat.name })}
                  on:manualLookup={(event) => dispatch('manualLookup', event.detail)} />
              {/if}
              <button
                type="button"
                class="feat-switch"
                aria-label={$t(draft.useCustomFeat ? 'customFeat.switchToBackground' : 'customFeat.switchToCustom')}
                title={$t(draft.useCustomFeat ? 'customFeat.switchToBackground' : 'customFeat.switchToCustom')}
                on:click={() => setFeatSource(draft.useCustomFeat ? 'background' : 'custom')}
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18">
                  <path d="M4 8h15m-4-4 4 4-4 4M20 16H5m4-4-4 4 4 4" />
                </svg>
              </button>
            </dd>
          </dl>
        </Section>

        {#if toolOpts.length}
          <Section issue="bgTool" title={$t('wizard.toolChoice')} count={draft.bgTool ? '1/1' : '0/1'} done={Boolean(draft.bgTool)}>
            <Choice collapsible label={$t('wizard.toolChoice')} value={draft.bgTool} options={toolOpts} on:change={(e) => draft = { ...draft, bgTool: e.detail }}
              on:manualLookup={(event) => dispatch('manualLookup', event.detail)} />
          </Section>
        {/if}

        <Section issue="languages" title={$t('wizard.languages')}
          count={`${draft.languages.length}/${LANGUAGE_COUNT}`} done={draft.languages.length === LANGUAGE_COUNT}>
          <Multi label={$t('wizard.languages')} options={languageOpts} value={draft.languages} max={LANGUAGE_COUNT}
            on:change={(e) => draft = { ...draft, languages: e.detail }} />
        </Section>
      </div>
      <div class="column">
        <Section issue="bgAbility" title={$t('wizard.abilityBonus')}
          count={draft.bgAbility.mode === 'plus1x3' || (draft.bgAbility.plus2 && draft.bgAbility.plus1 && draft.bgAbility.plus2 !== draft.bgAbility.plus1) ? '✓' : '0/1'}
          done={draft.bgAbility.mode === 'plus1x3' || Boolean(draft.bgAbility.plus2 && draft.bgAbility.plus1 && draft.bgAbility.plus2 !== draft.bgAbility.plus1)}>
          <Choice compact label={$t('wizard.abilityBonus')} value={draft.bgAbility.mode}
            options={[{ value: 'plus2plus1', label: '+2 / +1' }, { value: 'plus1x3', label: '+1 / +1 / +1' }]} on:change={(e) => setBonus({ mode: e.detail })} />
          {#if draft.bgAbility.mode === 'plus2plus1'}
            <p class="sub">+2</p>
            <Choice compact label="+2" value={draft.bgAbility.plus2} options={abilityOpts.map((o) => ({ ...o, disabled: o.value === draft.bgAbility.plus1 }))}
              on:change={(e) => setBonus({ plus2: e.detail })} />
            <p class="sub">+1</p>
            <Choice compact label="+1" value={draft.bgAbility.plus1} options={abilityOpts.map((o) => ({ ...o, disabled: o.value === draft.bgAbility.plus2 }))}
              on:change={(e) => setBonus({ plus1: e.detail })} />
          {/if}
        </Section>

        <Section title={$t('wizard.backgroundEquipment')}>
          <div class="options" role="radiogroup" aria-label={$t('wizard.backgroundEquipment')}>
            {#each [['a', bg.equipment.a], ['b', bg.equipment.b]] as [id, option]}
              <button type="button" role="radio" class="pick option" class:selected={draft.bgEquipment === id} aria-checked={draft.bgEquipment === id}
                on:click={() => draft = { ...draft, bgEquipment: id }}>
                <strong>{id.toUpperCase()}</strong>
                <span>{option.items ? itemsText(option) : format($t('wizard.goldOnly'), { gold: option.gold })}</span>
              </button>
            {/each}
          </div>
        </Section>
      </div>
    </div>

    {#if conflicts.length}<p class="warn" role="alert" data-issue="skillConflict" tabindex="-1">{format($t('wizard.skillConflict'), { skills: conflicts.map(skillName).join(', ') })}</p>{/if}

    {#if draft.useCustomFeat}
      <Section title={$t('customFeat.title')}>
        <CustomFeatEditor value={draft.customFeat} {spells}
          on:change={(event) => draft = { ...draft, customFeat: event.detail }} />
      </Section>
    {/if}

    {#if !draft.useCustomFeat && feat?.id === 'magic_initiate' && variant}
      <Section issue={`featChoices:${feat.id}`} title={$t('customFeat.spellAbility')} count={draft.bgSpells?.ability ? '✓' : '0/1'} done={Boolean(draft.bgSpells?.ability)}>
        <Choice compact label={$t('customFeat.spellAbility')} value={draft.bgSpells?.ability ?? ''}
          options={spellAbilityOpts}
          on:change={(event) => draft = { ...draft, bgSpells: { ...draft.bgSpells, ability: event.detail } }} />
      </Section>
      <Section issue="originCantrips" title={$t('wizard.originFeatCantrips')}
        count={`${draft.bgSpells?.cantrips?.length ?? 0}/2`} done={(draft.bgSpells?.cantrips?.length ?? 0) === 2}>
        {#if !spells.length}
          <p class="empty" role="status">{$t('wizard.spellsLoading')}</p>
        {:else}
          <Multi label={$t('wizard.originFeatCantrips')} options={featCantripOpts} value={draft.bgSpells?.cantrips ?? []} max={2}
            on:change={(event) => draft = { ...draft, bgSpells: { ...draft.bgSpells, cantrips: event.detail } }}
            on:manualLookup={(event) => dispatch('manualLookup', event.detail)} />
        {/if}
      </Section>
      <Section issue="originSpell" title={$t('wizard.originFeatSpell')}
        count={draft.bgSpells?.spell ? '1/1' : '0/1'} done={Boolean(draft.bgSpells?.spell)}>
        {#if !spells.length}
          <p class="empty" role="status">{$t('wizard.spellsLoading')}</p>
        {:else}
          <Choice compact collapsible label={$t('wizard.originFeatSpell')} value={draft.bgSpells?.spell ?? ''}
            options={featSpellOpts}
            on:change={(event) => draft = { ...draft, bgSpells: { ...draft.bgSpells, spell: event.detail } }}
            on:manualLookup={(event) => dispatch('manualLookup', event.detail)} />
        {/if}
      </Section>
    {:else if !draft.useCustomFeat && feat?.choices?.length}
      {@const key = `background:${bg.id}`}
      <Section title={featLabel}>
        <FeatChoiceFields {feat} level={draft.level} selectionKey={key}
          selections={draft.featChoices[key] ?? draft.featChoices[feat.id] ?? {}}
          {...featChoiceState(draft)}
          on:change={event => draft = { ...draft, featChoices: { ...draft.featChoices, [key]: event.detail.selections } }} />
      </Section>
    {/if}
  {/if}
</div>

<style>
  .step { display: grid; gap: 14px; }
  .column, .origin-grid { display: grid; min-width: 0; gap: 14px; align-items: start; }
  @container (min-width: 640px) {
    .origin-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  .facts { display: grid; grid-template-columns: fit-content(36%) minmax(0, 1fr); gap: 6px 14px; margin: 0; font-size: 14px; }
  .facts dt { color: var(--text-muted); }
  .facts dd { margin: 0; }
  .facts .feat-name { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .feat-name > span { flex: 1 1 95px; }
  .feat-switch { display:grid; flex:0 0 34px; place-items:center; width:34px; height:34px; padding:0; border:1px solid var(--border); border-radius:50%; background:var(--surface-2); color:var(--text-muted); cursor:pointer; }
  .feat-switch:hover { color:var(--accent); border-color:var(--accent); }
  .feat-switch svg { fill:none; stroke:currentColor; stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round; }
  .sub { margin: 4px 0 -2px; font-size: 13px; font-weight: 700; }
  .empty { margin: 0; text-align: center; color: var(--text-muted); padding: 12px 0; }
  .warn { margin: 0; padding: 8px 10px; border-left: 3px solid var(--danger); color: var(--danger); font-size: 13px; }
  .options { display: grid; gap: 8px; }
  .option { display: grid; grid-template-columns: 1fr; justify-items: center; gap: 8px; padding: 10px 12px; }
  .option span { font-size: 13px; line-height: 1.45; color: var(--text-muted); }
</style>
