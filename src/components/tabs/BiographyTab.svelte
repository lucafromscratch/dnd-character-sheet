<script>
  import Choice from '../ui/Choice.svelte'
  import { character, updateCharacter } from '../../stores/character.js'
  import { characterLabel } from '../../lib/characterCatalog.js'
  import { getBackground, BACKGROUNDS } from '../../lib/dataAccess.js'
  import { t, backgroundName, backgroundDescription, locale, toolName, toolIdFromText } from '../../i18n/index.js'

  $: c = $character
  $: background = c?.backgroundId ? getBackground(c.backgroundId) : null
  $: backgroundText = background ? backgroundDescription(background.id, $locale) || background.text : ''

  // Preserve the ID of an unavailable tool if a different proficiency is edited.
  $: tools = c.toolProficiencies.map(id => ({
    id, label: c.meta?.catalogRefs?.['tools/' + id]?.name || toolName(id),
  }))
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
    <div class="section-title">{$t('biography.appearance')}</div>
    <div class="bio-grid">
      {#each APPEARANCE_FIELDS as f}
        <div>
          <span class="field-label">{f.label}</span>
          <input class="fill" value={c[f.key]} on:change={(e) => updateCharacter({ [f.key]: e.target.value })} />
        </div>
      {/each}
    </div>
  </div>

  <div class="card pad">
    <div class="section-title">{$t('biography.background')}</div>
    <div class="background-editor">
      <span class="field-label">{$t('biography.backgroundSelectLabel')}</span>
      <Choice label={$t('biography.backgroundSelectLabel')} value={c.backgroundId ?? ''}
        options={[
          { value: '', label: $t('biography.backgroundNone') },
          ...(c.backgroundId && !background ? [{ value: c.backgroundId, label: characterLabel(c, 'backgrounds', c.backgroundId) }] : []),
          ...BACKGROUNDS.map(bg => ({ value: bg.id, label: backgroundName(bg.id, $locale), reference: { type: 'background', id: bg.id } })),
        ]} on:change={event => updateCharacter({ backgroundId: event.detail })} />
    </div>
    {#if background}
      <div class="background-block">
        <div class="background-name">{backgroundName(background.id, $locale)}</div>
        {#if backgroundText}
          <p class="background-text">{backgroundText}</p>
        {/if}
      </div>
    {:else if !c.backgroundId}
      <p class="empty-state">{$t('biography.backgroundNotSelected')}</p>
    {/if}
  </div>

  <div class="card pad">
    <div class="section-title">{$t('biography.personality')}</div>
    <div class="grid-2col">
      <div>
        <span class="field-label">{$t('biography.traits')}</span>
        <textarea class="fill" rows="3" value={c.personalityTraits} on:change={(e) => updateCharacter({ personalityTraits: e.target.value })}></textarea>
      </div>
      <div>
        <span class="field-label">{$t('biography.ideals')}</span>
        <textarea class="fill" rows="3" value={c.ideals} on:change={(e) => updateCharacter({ ideals: e.target.value })}></textarea>
      </div>
      <div>
        <span class="field-label">{$t('biography.bonds')}</span>
        <textarea class="fill" rows="3" value={c.bonds} on:change={(e) => updateCharacter({ bonds: e.target.value })}></textarea>
      </div>
      <div>
        <span class="field-label">{$t('biography.flaws')}</span>
        <textarea class="fill" rows="3" value={c.flaws} on:change={(e) => updateCharacter({ flaws: e.target.value })}></textarea>
      </div>
    </div>
  </div>

  <div class="card pad">
    <div class="section-title">{$t('biography.backstory')}</div>
    <textarea class="fill" rows="10" value={c.backstory} on:change={(e) => updateCharacter({ backstory: e.target.value })} placeholder={$t('biography.backstoryPlaceholder')}></textarea>
  </div>

  <div class="card pad">
    <div class="section-title">{$t('biography.proficienciesLanguages')}</div>
    <div class="grid-2col">
      <div><span class="field-label">{$t('biography.tools')}</span><textarea class="fill" rows="2" value={tools.map(tool => tool.label).join(', ')} on:change={(e) => editTools(e.target.value)}></textarea></div>
      <div><span class="field-label">{$t('biography.languages')}</span><textarea class="fill" rows="2" value={c.languages} on:change={(e) => updateCharacter({ languages: e.target.value })}></textarea></div>
    </div>
  </div>
</div>

<style>
  .background-editor { display: grid; gap: 8px; margin-bottom: 12px; }
  .background-block { display: grid; gap: 10px; }
  .background-name { font: 700 18px/1.3 var(--font-heading); color: var(--text); }
  .background-text { margin: 0; white-space: pre-wrap; color: var(--text); line-height: 1.6; }
  .empty-state { margin: 0; color: var(--text-muted); }
  .bio-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
</style>
