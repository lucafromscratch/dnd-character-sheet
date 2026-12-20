<script>
  import SourceBadges from './SourceBadges.svelte'
  import { createEventDispatcher } from 'svelte'
  import { t } from '../../i18n/index.js'
  import { SEARCH_THRESHOLD, filterOptions } from './selection.js'
  import ManualInfoButton from './ManualInfoButton.svelte'

  export let label
  export let options
  export let value
  export let multiple = false
  export let complete = false
  export let compact = false
  export let primary = false
  export let immediate = false
  export let searchPlaceholder = ''

  const dispatch = createEventDispatcher()
  let root
  let searchField
  let query = ''
  $: searchable = options.length > SEARCH_THRESHOLD
  $: visible = searchable ? filterOptions(options, query) : options

  function move(event) {
    cancel(event)
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const buttons = [...root.querySelectorAll('.tile:enabled')]
    const delta = ['ArrowUp', 'ArrowLeft'].includes(event.key) ? -1 : 1
    const index = (buttons.indexOf(event.currentTarget) + delta + buttons.length) % buttons.length
    const next = event.key === 'Home' ? buttons[0] : event.key === 'End' ? buttons.at(-1) : buttons[index]
    next?.focus()
    if (immediate) next?.click()
  }

  function cancel(event) {
    if (event.key !== 'Escape') return
    if (query) {
      event.preventDefault()
      query = ''
      searchField?.focus()
    } else {
      dispatch('cancel', event)
    }
  }
</script>

{#if searchable}
  <input type="search" on:keydown={cancel} bind:this={searchField} bind:value={query} placeholder={searchPlaceholder || $t('common.searchOptions')} aria-label={label + ' · ' + $t('common.searchOptions')} />
{/if}
<div class="choice" bind:this={root} class:primary class:compact class:long={searchable} role={multiple ? 'group' : 'radiogroup'} aria-label={label}>
  {#each visible as option (option.value)}
    {@const active = multiple ? value.includes(option.value) : value === option.value}
    <div class="choice-option" class:split-option={option.reference}>
      <button type="button" role={multiple ? 'button' : 'radio'} class="pick tile" class:selected={active}
        aria-checked={multiple ? undefined : active} aria-pressed={multiple ? active : undefined}
        disabled={multiple ? !active && (option.disabled || complete) : option.disabled}
        on:keydown={move} on:click={() => dispatch('choose', option.value)}>
        <span class="tile-label">{#if active}<span class="tick" aria-hidden="true">✓ </span>{/if}{option.label}</span>
        {#if option.reference}<span><SourceBadges reference={option.reference} /></span>{/if}
        {#if option.detail}<small>{option.detail}</small>{/if}
        {#if option.hint}<small>{option.hint}</small>{/if}
      </button>
      {#if option.reference}
        <ManualInfoButton reference={option.reference} name={option.label} />
      {/if}
    </div>
  {:else}
    <small role="status">{$t('common.noOptions')}</small>
  {/each}
</div>

<style>
  .choice { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(158px,100%), 1fr)); gap: 8px; }
  .choice.compact:not(:has(.split-option)) { grid-template-columns: repeat(auto-fit, minmax(min(var(--compact-width, 114px),100%), 1fr)); }
  .choice.long { max-height: min(45dvh, 410px); overflow: auto; padding: 3px; margin: -3px; }
  :global(.catalog) .choice.long { max-height: none; align-content: start; min-height: 0; }
  .choice-option { min-width: 0; }
  .tile { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; width: 100%; height: 100%; min-height: 46px; padding: 8px; overflow-wrap: anywhere; }
  .tile-label { hyphens: auto; font-weight: 600; font-size: 14px; line-height: 1.25; }
  .tick { color: var(--accent); margin-right: 4px; }
  small { font: 400 12px/1.35 var(--font-body); color: var(--text-muted); }
  input { width: 100%; min-width: 0; min-height: 46px; }
  .choice.primary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .primary .tile { min-height: 76px; text-align: left; align-items: flex-start; }
  .primary .tile-label { font-size: 16px; }
  @container (max-width: 315px) {
    .choice.primary { grid-template-columns: minmax(0, 1fr); }
    .primary .tile { min-height: 60px; }
  }
  @container (min-width: 510px) {
    .choice.primary { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
    .choice.primary:has(> :nth-child(4):last-child) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .primary .tile { min-height: 94px; padding-left: 16px; gap: 6px; }
    .primary .tile:hover { background: var(--selected-bg); }
    .primary .tile-label { font-size: 18px; }
    .primary small { font-size: 14px; }
  }
</style>
