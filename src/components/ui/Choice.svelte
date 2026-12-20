<script>
  import SourceBadges from './SourceBadges.svelte'
  import { createEventDispatcher, tick } from 'svelte'
  import { t } from '../../i18n/index.js'
  import { CATALOG_THRESHOLD, INLINE_OPTIONS, toggleValue } from './selection.js'
  import Modal from './Modal.svelte'
  import OptionPicker from './OptionPicker.svelte'
  import ManualInfoButton from './ManualInfoButton.svelte'
  import SelectionChips from './SelectionChips.svelte'

  export let options = []
  export let value = ''
  export let label = ''
  export let compact = false
  export let swap = false
  export let heading = ''
  export let issue = ''
  export let multiple = false
  export let max = 0
  export let persistent = false
  export let showLabel = false
  export let searchPlaceholder = ''

  const dispatch = createEventDispatcher()
  let expanded = false
  let root
  let dialog
  $: selected = multiple ? null : options.find(option => option.value === value)
  $: choices = swap ? options.filter(option => option.value !== value) : options
  $: complete = multiple ? max > 0 && value.length >= max : Boolean(selected)
  $: collapsible = !persistent && (swap || heading || multiple || options.length > INLINE_OPTIONS)
  $: catalog = !multiple && !heading && options.length > CATALOG_THRESHOLD
  $: folded = collapsible && complete && (!expanded || catalog)

  async function toggle(open) {
    expanded = open
    await tick()
    if (!root) return
    if (open && catalog) {
      dialog?.querySelector('input')?.focus()
      return
    }
    const target = open
      ? root.querySelector('input, [aria-checked="true"]:enabled, [aria-pressed="true"]:enabled') ?? root.querySelector('.tile:enabled')
      : root.querySelector('.change')
    const focus = root.closest('details:not([open])')?.querySelector('summary') ?? target
    focus?.focus({ preventScroll: true })
    focus?.scrollIntoView({ block: 'nearest' })
  }

  function choose(id) {
    if (!multiple) {
      if (value !== id) dispatch('change', id)
      if (collapsible) toggle(false)
      return
    }
    const next = toggleValue(value, id, max)
    if (next === value) return
    dispatch('change', next)
    if (collapsible && max && next.length === max) toggle(false)
  }

  function cancel(event) {
    if (expanded && complete) {
      event.preventDefault()
      toggle(false)
    }
  }
</script>

<div class="selector" class:primary={Boolean(heading)} bind:this={root} data-issue={issue}
  role="group" aria-label={label}>
  {#if multiple && value.length}
    <SelectionChips {options} {value} on:remove={event => choose(event.detail)} />
  {/if}
  {#if folded}
    <div class="picked" class:split-option={selected?.reference}>
      <button type="button" class="change" aria-expanded={expanded} aria-haspopup={catalog ? 'dialog' : undefined} aria-label={label + ' · ' + (selected?.label ?? '') + ' ' + $t(multiple ? 'common.edit' : 'wizard.change')} on:click={() => toggle(true)}>
        <svg class="check" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path d="m5 12 4 4L19 6"/></svg>
        <span class="copy">
          {#if showLabel}<small>{label}</small>{/if}
          <strong>{multiple ? label : selected.label}</strong>
          {#if selected?.reference}<span><SourceBadges reference={selected.reference} /></span>{/if}
          {#if selected?.hint}<small>{selected.hint}</small>{/if}
        </span>
        <span class="action">{$t(multiple ? 'common.edit' : 'wizard.change')}
          {#if swap}
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path d="M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4"/></svg>
          {:else}
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24"><path d="M4 16 16 4l4 4L8 20H4zM13 7l4 4"/></svg>
          {/if}
        </span>
      </button>
      {#if selected?.reference}
        <ManualInfoButton reference={selected.reference} name={selected.label} />
      {/if}
    </div>
  {:else if catalog}
    <button class="btn change browse" type="button" aria-haspopup="dialog" aria-expanded={expanded} on:click={() => toggle(true)}>
      {label}<span aria-hidden="true">›</span>
    </button>
  {:else}
    {#if heading || (collapsible && complete)}
      <div class="choice-heading">
        {#if heading}<h2>{heading}</h2>{:else}<strong>{label}</strong>{/if}
        {#if complete}
          <button type="button" class="cancel" on:keydown={event => event.key === 'Escape' && cancel(event)} aria-expanded="true" on:click={() => toggle(false)}>
            {$t(multiple ? 'common.close' : 'common.cancel')}
          </button>
        {/if}
      </div>
    {/if}
    <OptionPicker options={choices} {value} {compact} {label} {multiple} {complete} {searchPlaceholder}
      primary={Boolean(heading)} immediate={!multiple && !collapsible}
      on:choose={event => choose(event.detail)} on:cancel={event => cancel(event.detail)} />
  {/if}
</div>

{#if catalog && expanded}
  <Modal wide catalog title={label} overlayLevel={1400} on:close={() => toggle(false)}>
    <div class="catalog-options" bind:this={dialog}>
      <OptionPicker options={choices} {value} {label} {searchPlaceholder} on:choose={event => choose(event.detail)} />
    </div>
  </Modal>
{/if}

<style>
  .selector { display: grid; min-width: 0; grid-template-columns: minmax(0, 1fr); gap: 9px; overflow-wrap: anywhere; container-type: inline-size; }
  .choice-heading, .picked, .change, .action { display: flex; align-items: center; gap: 8px; }
  .choice-heading { justify-content: space-between; }
  h2 { margin: 0; font-size: 22px; letter-spacing: -.025em; }
  .cancel, .change { border: 0; background: transparent; color: var(--accent); font: 600 14px var(--font-body); cursor: pointer; min-height: 44px; }
  .picked { border: 1px solid color-mix(in srgb, var(--accent) 60%, var(--border)); background: var(--selected-bg); border-radius: var(--radius); gap: 0; }
  .change { flex: 1; min-width: 0; padding: 8px 10px; text-align: left; border-radius: var(--radius); }
  .change svg { stroke: currentColor; fill: none; stroke-width: 2; stroke-linecap: round; flex-shrink: 0; }
  .check { color: var(--success); }
  .copy { flex: 1; display: grid; gap: 3px; color: var(--text); }
  .action { color: color-mix(in srgb, var(--accent) 75%, var(--text)); white-space: nowrap; font-size: 13px; gap: 5px; }
  .change:hover .action, .cancel:hover { text-decoration: underline; }
  .browse { display: flex; justify-content: space-between; border: 1px solid var(--border-strong); background: var(--surface); color: var(--text); }
  .browse span { color: var(--accent); font-size: 20px; }
  .catalog-options { display: grid; grid-template-rows: auto minmax(0, 1fr); gap: 12px; min-height: 0; }
  small { font: 400 12px/1.35 var(--font-body); color: var(--text-muted); }
  .primary .copy strong { font-size: 16px; }
  .primary .change { min-height: 60px; }
  @container (max-width: 225px) {
    .action { font-size: 0; gap: 0; }
    .change { padding-inline: 6px; gap: 4px; }
  }
  @container (min-width: 510px) {
    .primary .copy strong { font-size: 18px; }
    .primary small { font-size: 14px; }
    .primary .change { padding: 14px 18px; }
    .primary h2 { font-size: 26px; }
  }
</style>
