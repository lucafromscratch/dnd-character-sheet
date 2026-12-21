<script>
  import SourceBadges from '../ui/SourceBadges.svelte'
  import { draftFeat, featOption } from '../../lib/libraryFeats.js'
  import { localFeatReference } from '../../lib/reference.js'
  import { t, format, skillName, abilityName, toolName } from '../../i18n/index.js'
  import { RULES as rules, BACKGROUNDS, getBackground, getFeat, getTool } from '../../lib/dataAccess.js'
  import { LANGUAGE_COUNT, startingLanguages, backgroundAlternatives, chooseBackgroundFeat, draftTools, skillConflicts, featChoiceState } from '../../lib/characterBuilder.js'
  import { wizardToolOptions } from './wizardState.js'
  import Choice from '../ui/Choice.svelte'
  import Multi from './Multi.svelte'
  import Section from './Section.svelte'
  import ManualInfoButton from '../ui/ManualInfoButton.svelte'
  import FeatChoiceFields from './FeatChoiceFields.svelte'
  import CustomFeatEditor from '../ui/CustomFeatEditor.svelte'

  export let draft
  export let spells = []

  $: bg = getBackground(draft.backgroundId)
  $: feat = bg ? getFeat(bg.feat) : null
  $: alternative = draft.backgroundFeatId ? draftFeat(draft, draft.backgroundFeatId) : null
  $: original = !draft.useCustomFeat && !draft.backgroundFeatId
  $: variant = feat?.variants?.find((v) => v.id === bg?.featChoice)
  $: featLabel = feat ? `${feat.name}${variant ? ` (${variant.name})` : ''}` : ''
  $: featCantripOpts = original && feat?.id === 'magic_initiate' && variant
    ? spells.filter((spell) => spell.level === 0 && spell.classes.includes(variant.id))
      .map((spell) => ({ value: spell.id, label: spell.name, hint: spell.school, reference: { type: 'spell', id: spell.id } }))
    : []
  $: featSpellOpts = original && feat?.id === 'magic_initiate' && variant
    ? spells.filter((spell) => spell.level === 1 && spell.classes.includes(variant.id))
      .map((spell) => ({ value: spell.id, label: spell.name, hint: spell.school, reference: { type: 'spell', id: spell.id } }))
    : []
  $: tp = bg?.toolProficiency
  $: tools = draftTools(draft)
  $: toolOpts = tp?.choice || tp?.variant ? wizardToolOptions(tools, 'bgTool', [tp.choice || tp.id], $t) : []
  $: selected = toolOpts.find(option => option.value === draft.bgTool)
  $: conflicts = skillConflicts(draft)
  $: abilityOpts = (bg?.abilityScoreOptions ?? []).map((id) => ({ value: id, label: abilityName(id) }))
  $: spellAbilityOpts = ['int', 'wis', 'cha'].map((id) => ({ value: id, label: abilityName(id) }))
  $: availableLanguages = startingLanguages(draft)
  $: languageOpts = rules.languages.standard.filter(l => l !== rules.languages.common)
    .map(l => ({ value: l, label: l, disabled: !availableLanguages.includes(l) && !draft.languages.includes(l) }))

  const pickBackground = (id) => {
    if (id === draft.backgroundId) return
    draft = { ...chooseBackgroundFeat(draft, 'background'), backgroundId: id, bgAbility: { mode: 'plus2plus1', plus2: '', plus1: '' }, bgTool: '', bgEquipment: 'a', bgSpells: { cantrips: [], spell: '', ability: '' } }
  }
  const setBonus = (patch) => { draft = { ...draft, bgAbility: { ...draft.bgAbility, ...patch } } }
  const itemsText = (option) => [...(option.items ?? []).map((i) => `${i.quantity > 1 ? i.quantity + ' ' : ''}${i.name}`), `${option.gold} ${$t('inventory.coin.gp')}`].join(', ')
</script>

<div class="step">
  <Choice issue="background" heading={$t('wizard.chooseBackground')}
    label={$t('wizard.background')} value={draft.backgroundId}
    options={BACKGROUNDS.map((b) => ({ value: b.id, label: b.name, hint: b === bg ? '' : b.skillProficiencies.map(skillName).join(' · '), reference: { type: 'background', id: b.id } }))}
    on:change={(e) => pickBackground(e.detail)}
  />

  {#if bg}
    <div class="origin-grid">
      <div class="column">
        <Section title={$t('wizard.originFeat')}>
          <Choice compact swap label={$t('wizard.originFeat')} value={draft.backgroundFeatId || (draft.useCustomFeat ? 'custom' : 'background')}
            options={[
              { value: 'background', label: featLabel, hint: bg.name, reference: { type: 'feat', id: feat.id } },
              ...backgroundAlternatives(draft).map(featOption),
              { value: 'custom', label: $t('customFeat.defaultName'), hint: draft.customFeat?.name?.trim(),
                reference: draft.customFeat?.name?.trim() ? localFeatReference(draft.customFeat, $t) : null },
            ]} on:change={event => draft = chooseBackgroundFeat(draft, event.detail)} />
        </Section>

        {#if alternative?.model || alternative?.choices?.length}
          {@const key = 'background:' + bg.id}
          <Section title={alternative.name}>
            <FeatChoiceFields feat={alternative} level={draft.level} selectionKey={key} selections={draft.featChoices[key] ?? {}}
              {tools}
              {...featChoiceState(draft, key)}
              on:change={event => draft = { ...draft, featChoices: { ...draft.featChoices, [key]: event.detail.selections } }} />
          </Section>
        {:else if draft.useCustomFeat}
          <Section title={$t('customFeat.title')}>
            <CustomFeatEditor value={draft.customFeat} {spells} takenTools={tools.takenExcept('customFeat')}
              on:change={(event) => draft = { ...draft, customFeat: event.detail }} />
          </Section>
        {/if}

        {#if original && feat?.id === 'magic_initiate' && variant}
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
                on:change={(event) => draft = { ...draft, bgSpells: { ...draft.bgSpells, cantrips: event.detail } }} />
            {/if}
          </Section>
          <Section issue="originSpell" title={$t('wizard.originFeatSpell')}
            count={draft.bgSpells?.spell ? '1/1' : '0/1'} done={Boolean(draft.bgSpells?.spell)}>
            {#if !spells.length}
              <p class="empty" role="status">{$t('wizard.spellsLoading')}</p>
            {:else}
              <Choice compact label={$t('wizard.originFeatSpell')} value={draft.bgSpells?.spell ?? ''}
                options={featSpellOpts}
                on:change={(event) => draft = { ...draft, bgSpells: { ...draft.bgSpells, spell: event.detail } }} />
            {/if}
          </Section>
        {:else if original && feat?.choices?.length}
          {@const key = `background:${bg.id}`}
          <Section title={featLabel}>
            <FeatChoiceFields {feat} level={draft.level} selectionKey={key}
              selections={draft.featChoices[key] ?? draft.featChoices[feat.id] ?? {}}
              {tools}
              {...featChoiceState(draft, key)}
              on:change={event => draft = { ...draft, featChoices: { ...draft.featChoices, [key]: event.detail.selections } }} />
          </Section>
        {/if}

        {#if tools.conflicts.length}
          <p class="warn" role="alert" data-issue="toolConflict" tabindex="-1">{format($t('wizard.toolConflict'), { tools: tools.conflicts.map(toolName).join(', ') })}</p>
        {/if}
        {#if toolOpts.length}
          {@const validTool = selected && !selected.disabled}
          <Section issue="bgTool" title={$t('wizard.toolChoice')} count={validTool ? '1/1' : '0/1'} done={Boolean(validTool)}>
            <Choice label={$t('wizard.toolChoice')} value={draft.bgTool} options={toolOpts} on:change={(e) => draft = { ...draft, bgTool: e.detail }} />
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
          <Choice label={$t('wizard.backgroundEquipment')} value={draft.bgEquipment}
            options={['a', 'b'].map(id => {
              const option = bg.equipment[id]
              return { value: id, label: id.toUpperCase(), detail: option.items ? itemsText(option) : format($t('wizard.goldOnly'), { gold: option.gold }) }
            })} on:change={event => draft = { ...draft, bgEquipment: event.detail }} />
        </Section>
      </div>
    </div>

    {#if conflicts.length}<p class="warn" role="alert" data-issue="skillConflict" tabindex="-1">{format($t('wizard.skillConflict'), { skills: conflicts.map(skillName).join(', ') })}</p>{/if}

    <Section title={$t('reference.backgroundGains')}>
      <dl class="facts">
        <dt>{$t('wizard.skills')}</dt><dd>{bg.skillProficiencies.map(skillName).join(', ')}</dd>
        <dt>{$t('wizard.tool')}</dt>
        <dd class="tool-name">
          {selected?.label ?? (tp.id ? getTool(tp.id).name : $t('wizard.artisanTool'))}
          {#if !toolOpts.length && tp.id}
            <SourceBadges reference={{ type: 'tool', id: tp.id }} />
            <ManualInfoButton reference={{ type: 'tool', id: tp.id }} name={toolName(tp.id)} />
          {/if}
        </dd>
      </dl>
    </Section>
  {/if}
</div>

<style>
  .step { display: grid; gap: 14px; }
  .column, .origin-grid { display: grid; min-width: 0; gap: 14px; align-items: start; }
  @container (min-width: 640px) {
    .origin-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  .facts { display: grid; align-items: center; grid-template-columns: fit-content(36%) minmax(0, 1fr); gap: 6px 14px; margin: 0; font-size: 14px; }
  .facts dt { color: var(--text-muted); }
  .facts dd { margin: 0; }
  .facts .tool-name { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .sub { margin: 4px 0 -2px; font-size: 13px; font-weight: 700; }
  .empty { margin: 0; text-align: center; color: var(--text-muted); padding: 12px 0; }
  .warn { margin: 0; padding: 8px 10px; border-left: 3px solid var(--danger); color: var(--danger); font-size: 13px; }
</style>
