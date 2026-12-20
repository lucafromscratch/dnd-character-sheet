<script>
  import SourceBadges from '../ui/SourceBadges.svelte'
  import { createEventDispatcher, tick } from 'svelte'
  import { t } from '../../i18n/index.js'
  import Section from './Section.svelte'
  import { normalizeSearch, toggleValue } from '../ui/selection.js'
  import Choice from '../ui/Choice.svelte'
  import SelectionChips from '../ui/SelectionChips.svelte'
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
  $: complete = value.length === max
  $: levels = [...new Set(options.map(s => s.level))].sort((a, b) => a - b)
  $: selected = options.filter(s => value.includes(s.id)).map(s => ({ value: s.id, label: s.name, reference: { type: 'spell', id: s.id } }))
  $: search = normalizeSearch(query)
  $: results = options.filter(s => (level === '' || s.level === level) && normalizeSearch(s.name).includes(search))

  async function toggle(id) {
    const next = toggleValue(value, id, max)
    if (next === value) return
    expanded = false
    dispatch('change', next)
    await tick()
    if (complete) trigger?.focus()
  }
</script>

<Section {issue} {title} count={`${value.length}/${max}`} done={value.length === max}>
  {#if selected.length}
    <SelectionChips {value} options={selected} on:remove={event => toggle(event.detail)} />
  {/if}
  {#if complete}
    <button class="btn" bind:this={trigger} type="button" aria-expanded={expanded} on:click={() => expanded = !expanded}>
      {expanded ? $t('common.close') : $t('common.edit')} · {title}
    </button>
  {/if}
  {#if !complete || expanded}
    <div class="filters">
      <input type="search" bind:value={query} placeholder={$t('wizard.searchSpells')} aria-label={`${title} · ${$t('wizard.searchSpells')}`} />
      {#if levels.length > 1}
        <Choice compact label={$t('wizard.spellLevel')} value={level}
          options={[{ value: '', label: $t('wizard.allLevels') }, ...levels.map(number => ({ value: number, label: $t('wizard.level') + ' ' + number }))]}
          on:change={event => level = event.detail} />
      {/if}
    </div>
    <div class="results" role="group" aria-label={title}>
      {#each results as spell (spell.id)}
        {@const chosen = value.includes(spell.id)}
        <div class="result split-option">
          <button type="button" class="pick" class:selected={chosen} aria-pressed={chosen}
            disabled={!chosen && value.length >= max} on:click={() => toggle(spell.id)}>
            <strong>{spell.name} <SourceBadges reference={{ type: 'spell', id: spell.id }} /></strong>
            <small>{[spell.level ? spell.level + '°' : '', spell.school, spell.concentration ? $t('wizard.concentration') : '', spell.ritual ? $t('wizard.ritual') : ''].filter(Boolean).join(' · ')}</small>
          </button>
          <ManualInfoButton reference={{ type: 'spell', id: spell.id }}
            name={spell.name} />
        </div>
      {:else}
        <p role="status">{$t('common.noOptions')}</p>
      {/each}
    </div>
  {/if}
</Section>

<style>
  .filters { display: grid; gap: 8px; }
  .filters input { width: 100%; min-width: 0; min-height: 46px; background: var(--surface); }
  .results { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(265px,100%), 1fr)); gap: 8px; max-height: clamp(180px, 36dvh, 360px); overflow: auto; padding: 4px; margin: -4px; }
  .pick { display: grid; align-content: center; gap: 4px; width: 100%; height: 100%; min-height: 62px; padding: 10px 12px; text-align: left; font-size: 14px; }
  small, p { font-size: 13px; color: var(--text-muted); }
</style>
