<script>
  import { createEventDispatcher, tick } from 'svelte'
  import { t, format } from '../../i18n/index.js'
  import ManualInfoButton from '../ui/ManualInfoButton.svelte'

  export let options = []
  export let value = ''
  export let label = ''
  export let compact = false
  export let collapsible = false
  export let heading = ''
  export let issue = ''

  const dispatch = createEventDispatcher()
  let expanded = false
  let query = ''
  let root
  $: selected = options.find(option => option.value === value)
  $: folded = collapsible && selected && !expanded
  $: searchable = collapsible && options.length > 12
  const normalize = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  $: visible = searchable && query.trim()
    ? options.filter(option => normalize(option.label).includes(normalize(query.trim())))
    : options

  const toggle = async (open) => {
    expanded = open
    query = ''
    await tick()
    if (!root) return
    const target = open
      ? root.querySelector('input, [aria-checked="true"]:enabled') ?? root.querySelector('.tile:enabled')
      : root.querySelector('.change')
    const focus = root.closest('details:not([open])')?.querySelector('summary') ?? target
    focus?.focus({ preventScroll: true })
    focus?.scrollIntoView({ block: 'nearest' })
  }

  const choose = (item) => {
    dispatch('change', item.value)
    if (collapsible) toggle(false)
  }
  const move = (event) => {
    const keys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End']
    if (!keys.includes(event.key)) return
    event.preventDefault()
    const buttons = [...root.querySelectorAll('.tile:enabled')]
    const delta = ['ArrowUp', 'ArrowLeft'].includes(event.key) ? -1 : 1
    const index = (buttons.indexOf(event.currentTarget) + delta + buttons.length) % buttons.length
    const next = event.key === 'Home' ? buttons[0] : event.key === 'End' ? buttons.at(-1) : buttons[index]
    next?.focus()
    if (!collapsible) next?.click()
  }
</script>

<div class="selector" class:primary={Boolean(heading)} bind:this={root} data-issue={issue}>
  {#if folded}
    <div class="picked">
      <button type="button" class="change" aria-expanded="false" on:click={() => toggle(true)}>
        <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24"><path d="m5 12 4 4L19 6"/></svg>
        <span class="copy">
          <strong>{selected.label}</strong>
          {#if selected.hint}<small>{selected.hint}</small>{/if}
        </span>
        <span class="action">{$t('wizard.change')} <span aria-hidden="true">⌄</span></span>
      </button>
      {#if selected.reference}
        <ManualInfoButton reference={selected.reference} label={format($t('wizard.consultManualEntry'), { name: selected.label })}
          on:manualLookup={(event) => dispatch('manualLookup', event.detail)} />
      {/if}
    </div>
  {:else}
    {#if heading || (collapsible && selected)}
      <div class="choice-heading">
        {#if heading}<h2>{heading}</h2>{:else}<strong>{label}</strong>{/if}
        {#if selected}<button type="button" class="cancel" aria-expanded="true" on:click={() => toggle(false)}>{$t('common.cancel')}</button>{/if}
      </div>
    {/if}
    {#if searchable}
      <input type="search" bind:value={query} placeholder={$t('common.searchOptions')} aria-label={`${label} · ${$t('common.searchOptions')}`} />
    {/if}
    <div class="choice" class:compact role="radiogroup" aria-label={label}>
      {#each visible as option (option.value)}
        <div class="choice-option">
          <button type="button" role="radio" class="pick tile" class:selected={value === option.value} class:hasManual={Boolean(option.reference)}
            aria-checked={value === option.value} disabled={option.disabled}
            on:keydown={move} on:click={() => choose(option)}>
            <span class="tile-label">{option.label}</span>
            {#if heading && option.hint}<small>{option.hint}</small>{/if}
          </button>
          {#if option.reference}
            <ManualInfoButton reference={option.reference} label={format($t('wizard.consultManualEntry'), { name: option.label })}
              on:manualLookup={(event) => dispatch('manualLookup', event.detail)} />
          {/if}
        </div>
      {:else}
        {#if searchable}<small>{$t('common.noOptions')}</small>{/if}
      {/each}
    </div>
  {/if}
</div>

<style>
  .selector { display: grid; min-width: 0; gap: 10px; overflow-wrap: anywhere; }
  .choice-heading, .picked, .change { display: flex; align-items: center; gap: 10px; }
  .choice-heading { justify-content: space-between; }
  h2 { margin: 0; font-size: 22px; letter-spacing: -.025em; }
  .cancel, .change { border: 0; background: transparent; color: var(--accent); font: 600 14px var(--font-body); cursor: pointer; min-height: 44px; }
  .picked { border: 1px solid color-mix(in srgb, var(--accent) 60%, var(--border)); background: var(--selected-bg); border-radius: var(--radius); gap: 0; padding-right: 6px; }
  .change { flex: 1; min-width: 0; padding: 10px 12px; text-align: left; border-radius: var(--radius); }
  .change svg { stroke: currentColor; fill: none; stroke-width: 2; stroke-linecap: round; flex-shrink: 0; }
  .copy { flex: 1; display: grid; gap: 3px; color: var(--text); }
  .action { white-space: nowrap; font-size: 13px; }
  .change:hover .action, .cancel:hover { text-decoration: underline; }
  .choice { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(148px,100%), 1fr)); gap: 8px; }
  .choice.compact { grid-template-columns: repeat(auto-fit, minmax(min(110px,100%), 1fr)); }
  .choice-option { position: relative; min-width: 0; }
  .tile { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; width: 100%; height: 100%; min-height: 48px; padding: 8px 10px; overflow-wrap: anywhere; }
  .tile.hasManual { padding-right: 38px; }
  .choice-option :global(.manual-info) { position: absolute; top: 50%; right: 4px; transform: translateY(-50%); }
  .tile-label { font-weight: 600; font-size: 14px; line-height: 1.25; }
  small { font: 400 12px/1.35 var(--font-body); color: var(--text-muted); }
  input { width: 100%; min-width: 0; min-height: 46px; }
  .primary .choice { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .primary .tile { min-height: 72px; text-align: left; align-items: flex-start; }
  .primary .tile-label, .primary .copy strong { font-size: 16px; }
  .primary .change { min-height: 60px; }
  @media (min-width: 510px) and (max-width: 699px) {
    .primary .choice { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  }
  @media (min-width: 700px) {
    .primary { gap: 18px; }
    .primary .choice { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
    .primary .choice:has(> :nth-child(4):last-child) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .primary .tile { min-height: 94px; padding-left: 20px; padding-right: 46px; gap: 6px; border-radius: var(--radius-lg); }
    .primary .tile:hover { background: var(--selected-bg); }
    .primary .tile-label, .primary .copy strong { font-size: 18px; }
    .primary small { font-size: 14px; }
    .primary .choice-option :global(.manual-info) { right: 10px; }
    .primary .change { padding: 14px 18px; }
    .primary h2 { font-size: 26px; }
  }
</style>
