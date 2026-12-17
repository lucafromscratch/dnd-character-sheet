<script>
  import { createEventDispatcher, tick } from 'svelte'
  import { t, format } from '../../i18n/index.js'
  import Section from './Section.svelte'
  import ManualInfoButton from '../ui/ManualInfoButton.svelte'

  export let issue
  export let title
  export let options
  export let value
  export let max
  const dispatch = createEventDispatcher()
  let trigger
  let expanded = false
  let query = ''
  let level = ''
  const normalize = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  $: complete = value.length === max
  $: levels = [...new Set(options.map(s => s.level))].sort((a, b) => a - b)
  $: selected = options.filter(s => value.includes(s.id))
  $: search = normalize(query.trim())
  $: results = options.filter(s => (level === '' || s.level === level) && normalize(s.name).includes(search))

  async function toggle(id) {
    if (value.includes(id)) {
      expanded = false
      dispatch('change', value.filter(other => other !== id))
    } else if (value.length < max) {
      dispatch('change', [...value, id])
      await tick()
      if (complete) trigger?.focus()
    }
  }
</script>

<Section {issue} {title} count={`${value.length}/${max}`} done={value.length === max}>
  {#if selected.length}
    <div class="selected-spells" role="group" aria-label={$t('wizard.selected')}>
      {#each selected as spell (spell.id)}
        <button type="button" class="remove" aria-label={format($t('wizard.removeSpell'), { name: spell.name })} on:click={() => toggle(spell.id)}>
          {spell.name} <span aria-hidden="true">×</span>
        </button>
      {/each}
    </div>
  {/if}
  {#if complete}
    <button class="btn" bind:this={trigger} type="button" aria-expanded={expanded} on:click={() => expanded = !expanded}>
      {expanded ? $t('common.close') : $t('wizard.change')} · {title}
    </button>
  {/if}
  {#if !complete || expanded}
    <div class="filters">
      <input type="search" bind:value={query} placeholder={$t('wizard.searchSpells')} aria-label={`${title} · ${$t('wizard.searchSpells')}`} />
      {#if levels.length > 1}
        <select bind:value={level} aria-label={$t('wizard.spellLevel')}>
          <option value="">{$t('wizard.allLevels')}</option>
          {#each levels as number}<option value={number}>{$t('wizard.level')} {number}</option>{/each}
        </select>
      {/if}
    </div>
    <div class="results" role="group" aria-label={title}>
      {#each results as spell (spell.id)}
        {@const chosen = value.includes(spell.id)}
        <div class="result">
          <button type="button" class="pick" class:selected={chosen} aria-pressed={chosen}
            disabled={!chosen && value.length >= max} on:click={() => toggle(spell.id)}>
            <strong>{spell.name}</strong>
            <small>{[spell.level ? spell.level + '°' : '', spell.school, spell.concentration ? $t('wizard.concentration') : '', spell.ritual ? $t('wizard.ritual') : ''].filter(Boolean).join(' · ')}</small>
          </button>
          <ManualInfoButton reference={{ type: 'spell', id: spell.id }}
            label={format($t('wizard.consultManualEntry'), { name: spell.name })} on:manualLookup />
        </div>
      {:else}
        <p role="status">{$t('common.noOptions')}</p>
      {/each}
    </div>
  {/if}
</Section>

<style>
  .filters, .selected-spells { display: flex; flex-wrap: wrap; gap: 6px; }
  .filters input { flex: 1 1 140px; min-width: 0; }
  .filters select, .filters input { min-height: 46px; background: var(--surface); }
  .remove { display: flex; align-items: center; gap: 8px; padding: 6px 12px; min-height: 38px; background: var(--selected-bg); color: var(--text); font: 600 13px var(--font-body); border: 1px solid var(--accent); border-radius: var(--radius-pill); cursor: pointer; }
  .remove span { color: var(--accent); font-size: 18px; }
  .results { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(265px,100%), 1fr)); gap: 8px; max-height: clamp(180px, 36dvh, 360px); overflow: auto; padding: 4px; margin: -4px; }
  .result { position: relative; }
  .result :global(.manual-info) { position: absolute; top: 50%; right: 4px; transform: translateY(-50%); }
  .pick { display: grid; align-content: center; gap: 4px; width: 100%; height: 100%; min-height: 62px; padding: 10px 40px 10px 12px; text-align: left; font-size: 14px; }
  small, p { font-size: 13px; color: var(--text-muted); }
</style>
