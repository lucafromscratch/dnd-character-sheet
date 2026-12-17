<script>
  import { CATALOG_THRESHOLD } from './selection.js'
  import { dialogFocus } from './dialogFocus.js'
  import CloseButton from './CloseButton.svelte'
  import { createEventDispatcher, tick } from 'svelte'
  import { t, format } from '../../i18n/index.js'
  import PanelEditToggle from './PanelEditToggle.svelte'
  import Choice from './Choice.svelte'
  import SelectionChips from './SelectionChips.svelte'

  export let label = ''
  export let value = []
  export let options = []
  export let maxSelections = 0
  export let minSelections = 0
  export let searchPlaceholder = ''
  export let compact = false
  export let iconOnly = false
  export let showMaxCount = false

  const dispatch = createEventDispatcher()
  let root
  let open = false
  let draftValues = []
  $: modal = iconOnly || options.length > CATALOG_THRESHOLD
  $: complete = maxSelections > 0 && value.length >= maxSelections

  const show = async () => {
    draftValues = [...value]
    open = true
    await tick()
    root?.querySelector('input[type=search]')?.focus()
  }

  const close = () => { open = false }

  const save = () => {
    if (draftValues.length < minSelections) return
    close()
    dispatch('change', draftValues)
  }
</script>

<div class="multi-picker" bind:this={root}>
  {#if !modal}
    {#if showMaxCount}
      <div class="count-row"><strong>{label}</strong>
        <span class:complete role="status">{value.length}{maxSelections ? '/' + maxSelections : ''}</span>
      </div>
    {/if}
    <Choice multiple {compact} {options} {value} max={maxSelections} {label} {searchPlaceholder} on:change />
  {:else if iconOnly}
    <PanelEditToggle editing={false} ariaLabel={label} expanded={open} on:toggle={show} />
  {:else}
    {#if value.length}
      <SelectionChips {options} {value} on:remove={event => dispatch('change', value.filter(id => id !== event.detail))} />
    {/if}
    <button type="button" class="btn multi-picker-trigger" class:compact aria-haspopup="dialog" aria-expanded={open} on:click={show}>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <path d="M4 5h16M4 12h16M4 19h16"/><path d="m8 5 2 2 4-4m-6 9 2 2 4-4"/>
      </svg>
      <span>{value.length ? $t('common.edit') + ' · ' : ''}{label} <span class="multi-picker-count" class:complete>({value.length}{showMaxCount && maxSelections ? `/${maxSelections}` : ''})</span></span>
    </button>
  {/if}

  {#if open}
    <div class="multi-picker-backdrop" role="presentation" on:click={(event) => event.target === event.currentTarget && close()}>
      <div class="multi-picker-dialog" use:dialogFocus={close} role="dialog" aria-modal="true" aria-label={label}>
        <header class="multi-picker-header">
          <div>
            <h2>{label}</h2>
            <p>{#if maxSelections}{format($t('common.selectedCount'), { count: draftValues.length, max: maxSelections })}{:else}{format($t('common.selectedItems'), { count: draftValues.length })}{/if}</p>
          </div>
          <CloseButton on:click={close} />
        </header>

        <div class="multi-picker-list">
          <Choice persistent multiple {options} value={draftValues} max={maxSelections} {label} {searchPlaceholder}
            on:change={event => draftValues = event.detail} />
        </div>

        <footer class="multi-picker-footer">
          <button type="button" class="btn" on:click={close}>{$t('common.cancel')}</button>
          <button type="button" class="btn btn-accent" disabled={draftValues.length < minSelections} on:click={save}>{$t('common.done')}</button>
        </footer>
      </div>
    </div>
  {/if}
</div>

<style>
  .multi-picker { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; min-width: 0; }
  .count-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 14px; }
  .count-row span { color: var(--warning); font-weight: 700; }
  .count-row .complete, .multi-picker-count.complete { color: var(--success); }
  .multi-picker-trigger { width:100%; min-height:42px; justify-content:flex-start; gap:8px; padding:7px 10px; text-align:left; font-size:13px; line-height:1.2; }
  .multi-picker-trigger.compact { min-height:44px; padding:7px 10px; gap:7px; font-size:14px; }
  .multi-picker-trigger svg { flex:0 0 16px; width:16px; height:16px; }
  .multi-picker-count { color:var(--text-muted); }
  .multi-picker-backdrop { position:fixed; z-index:1400; inset:0; display:grid; place-items:center; padding:16px; background:rgba(0,0,0,.58); }
  .multi-picker-dialog { display:flex; flex-direction:column; width:min(760px,100%); min-width:0; overflow-wrap:anywhere; max-height:min(820px,90dvh); padding:16px; border:1px solid var(--border-strong); border-radius:var(--radius-lg); background:var(--surface); color:var(--text); box-shadow:0 18px 50px rgba(0,0,0,.36); }
  .multi-picker-header { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:12px; }
  .multi-picker-header h2 { margin:0; font:700 18px var(--font-heading); }
  .multi-picker-header p { margin:4px 0 0; color:var(--text-muted); font-size:13px; }
  .multi-picker-list { display: flex; flex-direction: column; min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 4px; }
  .multi-picker-list :global(.selector) { display: flex; flex-direction: column; min-height: 0; }
  .multi-picker-list :global(.choice) { min-height: 0; max-height: none; overflow: auto; align-content: start; padding: 3px; margin: -3px; }
  .multi-picker-list :global(.chips), .multi-picker-list :global(input) { flex-shrink: 0; }
  .multi-picker-footer { display:flex; justify-content:flex-end; gap:8px; padding-top:12px; }
  .multi-picker-footer .btn { min-width:104px; min-height:48px; }
  @media (max-width:699px) {
    .multi-picker-backdrop { padding:0; align-items:end; }
    .multi-picker-dialog { height:100dvh; max-height:100dvh; padding:16px 14px calc(14px + env(safe-area-inset-bottom, 0px)); border-radius:var(--radius-lg) var(--radius-lg) 0 0; }
    .multi-picker-list { flex: 1; }
  }
</style>
