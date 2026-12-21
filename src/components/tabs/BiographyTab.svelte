<script>
  import RuleIcon from '../ui/RuleIcon.svelte'
  import PanelEditToggle from '../ui/PanelEditToggle.svelte'
  import RuleLink from '../ui/RuleLink.svelte'
  import { manualCatalog } from '../ui/manual.js'
  import { referenceKey } from '../../lib/catalogChoices.js'
  import { customLibrary } from '../../stores/customLibrary.js'
  import { sheetFeatReference } from '../../lib/sheetFeatures.js'
  import Choice from '../ui/Choice.svelte'
  import { character, updateCharacter } from '../../stores/character.js'
  import { characterLabel } from '../../lib/characterCatalog.js'
  import { getBackground, BACKGROUNDS } from '../../lib/dataAccess.js'
  import { t, backgroundName, locale, toolName, toolIdFromText } from '../../i18n/index.js'

  $: c = $character
  $: background = c?.backgroundId ? getBackground(c.backgroundId) : null
  let editingBackground = false
  $: index = manualCatalog($t, $customLibrary).index
  $: entry = background && index.get(referenceKey('background', background.id))
  $: assigned = c.features.find(f => f.source === 'background:' + c.backgroundId)

  // Preserve the ID of an unavailable tool if a different proficiency is edited.
  $: tools = c.toolProficiencies.map(id => ({
    id, label: c.meta?.catalogRefs?.['tools/' + id]?.name || toolName(id),
  }))
  let toolsDraft = null
  const editTools = value => updateCharacter({
    toolProficiencies: value.split(',').map(part =>
      tools.find(tool => tool.label === part.trim())?.id ?? toolIdFromText(part)
    ).filter(Boolean),
  })

  $: APPEARANCE_FIELDS = [
    { key: 'age', label: $t('biography.age') }, { key: 'height', label: $t('biography.height') }, { key: 'weight', label: $t('biography.weight') },
    { key: 'eyes', label: $t('biography.eyes') }, { key: 'skin', label: $t('biography.skin') }, { key: 'hair', label: $t('biography.hair') },
  ]
</script>

<div class="stack">
  <div class="card pad">
    <div class="section-title"><RuleIcon type="eye" /> {$t('biography.appearance')}</div>
    <div class="bio-grid">
      {#each APPEARANCE_FIELDS as f}
        <div>
          <span class="field-label">{f.label}</span>
          <input class="fill" value={c[f.key]} on:input={(e) => updateCharacter({ [f.key]: e.target.value })} />
        </div>
      {/each}
    </div>
  </div>

  <div class="card pad">
    <div class="panel-head">
      <div class="section-title"><RuleIcon type="background" /> {$t('biography.background')}</div>
      <PanelEditToggle editing={editingBackground} on:toggle={e => editingBackground = e.detail} />
    </div>
    {#if editingBackground || !c.backgroundId}
    <div class="background-editor">
      <span class="field-label">{$t('biography.backgroundSelectLabel')}</span>
      <Choice label={$t('biography.backgroundSelectLabel')} value={c.backgroundId ?? ''}
        options={[
          { value: '', label: $t('biography.backgroundNone') },
          ...(c.backgroundId && !background ? [{ value: c.backgroundId, label: characterLabel(c, 'backgrounds', c.backgroundId) }] : []),
          ...BACKGROUNDS.map(bg => ({ value: bg.id, label: backgroundName(bg.id, $locale), reference: { type: 'background', id: bg.id } })),
        ]} on:change={event => { updateCharacter({ backgroundId: event.detail }); editingBackground = false }} />
    </div>
    {:else}
      <RuleLink reference={{ type: 'background', id: c.backgroundId }} name={characterLabel(c, 'backgrounds', c.backgroundId)} />
    {/if}
    {#if entry}
      <dl class="background-block">
        {#each entry.fields.filter(field => field.label !== $t('wizard.backgroundEquipment')) as field}
          <div>
            <dt>{field.label}</dt>
            <dd>
              {#if field.link?.startsWith('feat:') && assigned}
                <RuleLink reference={sheetFeatReference(assigned, index, $t)} name={assigned.name} />
              {:else if field.link}
                <RuleLink reference={field.link} name={field.value} />
              {:else}
                {field.value}
              {/if}
            </dd>
          </div>
        {/each}
      </dl>
      {#if entry.description}<p class="background-text">{entry.description}</p>{/if}
    {/if}
  </div>

  <div class="card pad">
    <div class="section-title"><RuleIcon type="crown" /> {$t('biography.personality')}</div>
    <div class="grid-2col">
      <div>
        <span class="field-label">{$t('biography.traits')}</span>
        <textarea class="fill" rows="3" value={c.personalityTraits} on:input={(e) => updateCharacter({ personalityTraits: e.target.value })}></textarea>
      </div>
      <div>
        <span class="field-label">{$t('biography.ideals')}</span>
        <textarea class="fill" rows="3" value={c.ideals} on:input={(e) => updateCharacter({ ideals: e.target.value })}></textarea>
      </div>
      <div>
        <span class="field-label">{$t('biography.bonds')}</span>
        <textarea class="fill" rows="3" value={c.bonds} on:input={(e) => updateCharacter({ bonds: e.target.value })}></textarea>
      </div>
      <div>
        <span class="field-label">{$t('biography.flaws')}</span>
        <textarea class="fill" rows="3" value={c.flaws} on:input={(e) => updateCharacter({ flaws: e.target.value })}></textarea>
      </div>
    </div>
  </div>

  <div class="card pad">
    <div class="section-title"><RuleIcon type="feather" /> {$t('biography.backstory')}</div>
    <textarea class="fill" rows="10" value={c.backstory} on:input={(e) => updateCharacter({ backstory: e.target.value })} placeholder={$t('biography.backstoryPlaceholder')}></textarea>
  </div>

  <div class="card pad">
    <div class="section-title"><RuleIcon type="book" /> {$t('biography.proficienciesLanguages')}</div>
    <div class="grid-2col">
      <div><span class="field-label">{$t('biography.tools')}</span><textarea class="fill" rows="2" value={toolsDraft ?? tools.map(tool => tool.label).join(', ')}
        on:input={e => { toolsDraft = e.target.value; editTools(toolsDraft) }} on:blur={() => toolsDraft = null}></textarea></div>
      <div><span class="field-label">{$t('biography.languages')}</span><textarea class="fill" rows="2" value={c.languages} on:input={(e) => updateCharacter({ languages: e.target.value })}></textarea></div>
    </div>
  </div>
</div>

<style>
  .background-editor { display: grid; gap: 8px; margin-bottom: 12px; }
  .background-block { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(224px, 100%), 1fr)); gap: 12px; margin: 6px 0; }
  dt { color: var(--text-muted); font-size: 13px; }
  dd { display: flex; align-items: center; font-size: 14px; margin: 0; min-height: 40px; }
  .background-text { margin: 0; white-space: pre-wrap; color: var(--text); line-height: 1.6; }
  .bio-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  @media (min-width: 550px) { .bio-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
  @media (min-width: 1140px) { .bio-grid { grid-template-columns: repeat(6, minmax(0, 1fr)); } }
</style>
