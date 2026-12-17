<script>
  import { dialogFocus } from './dialogFocus.js'
  import CloseButton from './CloseButton.svelte'
  import { createEventDispatcher, tick } from 'svelte'
  import { t, format } from '../../i18n/index.js'
  import PanelEditToggle from './PanelEditToggle.svelte'
  import ManualInfoButton from './ManualInfoButton.svelte'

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
  let search = ''
  $: selectedCount = draftValues.length
  $: filteredOptions = options.filter(option =>
    `${option.label} ${option.detail || ''} ${option.hint || ''}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
  )

  const show = async () => {
    draftValues = [...value]
    search = ''
    open = true
    await tick()
    root?.querySelector('.multi-select-search')?.focus()
  }

  const close = () => { open = false }

  const toggle = (option) => {
    const hasValue = draftValues.includes(option.value)
    if (hasValue) draftValues = draftValues.filter(value => value !== option.value)
    else if (!maxSelections || draftValues.length < maxSelections) draftValues = [...draftValues, option.value]
  }

  const save = () => {
    if (draftValues.length < minSelections) return
    value = [...draftValues]
    dispatch('change', value)
    close()
  }

</script>

<div class="multi-picker" bind:this={root}>
  {#if iconOnly}
    <PanelEditToggle editing={false} ariaLabel={label} expanded={open} on:toggle={show} />
  {:else}
    <button type="button" class="btn multi-picker-trigger" class:compact aria-haspopup="dialog" aria-expanded={open} on:click={show}>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <path d="M4 5h16M4 12h16M4 19h16"/><path d="m8 5 2 2 4-4m-6 9 2 2 4-4"/>
      </svg>
      <span>{label} <span class="multi-picker-count">({value.length}{showMaxCount && maxSelections ? `/${maxSelections}` : ''})</span></span>
    </button>
  {/if}

  {#if open}
    <div class="multi-picker-backdrop" role="presentation" on:click={(event) => event.target === event.currentTarget && close()}>
      <div class="multi-picker-dialog" use:dialogFocus={close} role="dialog" aria-modal="true" aria-label={label}>
        <header class="multi-picker-header">
          <div>
            <h2>{label}</h2>
            <p>{#if maxSelections}{format($t('common.selectedCount'), { count: selectedCount, max: maxSelections })}{:else}{format($t('common.selectedItems'), { count: selectedCount })}{/if}</p>
          </div>
          <CloseButton on:click={close} />
        </header>

        <input class="multi-select-search" type="search" bind:value={search} placeholder={searchPlaceholder || $t('common.searchOptions')} aria-label={$t('common.searchOptions')} />

        <div class="multi-picker-list">
          {#if filteredOptions.length}
            {#each filteredOptions as option (option.value)}
              {@const selected = draftValues.includes(option.value)}
              <div class="multi-picker-option-row">
                <button
                  type="button" class="pick multi-picker-option" class:selected aria-pressed={selected}
                  disabled={!selected && (option.disabled || (maxSelections > 0 && selectedCount >= maxSelections))}
                  on:click={() => toggle(option)}
                >
                  <span class="multi-picker-option-copy">
                    <strong>{option.label}</strong>
                    {#if option.detail}<small>{option.detail}</small>{/if}
                    {#if option.hint}<small>{option.hint}</small>{/if}
                  </span>
                </button>
                {#if option.reference}
                  <ManualInfoButton reference={option.reference} label={format($t('wizard.consultManualEntry'), { name: option.label })}
                    on:manualLookup={(event) => dispatch('manualLookup', event.detail)} />
                {/if}
              </div>
            {/each}
          {:else}
            <p class="multi-picker-empty">{$t('common.noOptions')}</p>
          {/if}
        </div>

        <footer class="multi-picker-footer">
          <button type="button" class="btn" on:click={close}>{$t('common.cancel')}</button>
          <button type="button" class="btn btn-accent" disabled={selectedCount < minSelections} on:click={save}>{$t('common.done')}</button>
        </footer>
      </div>
    </div>
  {/if}
</div>

<style>
  .multi-picker { min-width:0; }
  .multi-picker-trigger { width:100%; min-height:42px; justify-content:flex-start; gap:8px; padding:7px 10px; text-align:left; font-size:13px; line-height:1.2; }
  .multi-picker-trigger.compact { min-height:44px; padding:7px 10px; gap:7px; font-size:14px; }
  .multi-picker-trigger svg { flex:0 0 16px; width:16px; height:16px; }
  .multi-picker-count { color:var(--text-muted); }
  .multi-picker-backdrop { position:fixed; z-index:1400; inset:0; display:grid; place-items:center; padding:16px; background:rgba(0,0,0,.58); }
  .multi-picker-dialog { display:flex; flex-direction:column; width:min(760px,100%); min-width:0; overflow-wrap:anywhere; max-height:min(820px,90dvh); padding:16px; border:1px solid var(--border-strong); border-radius:var(--radius-lg); background:var(--surface); color:var(--text); box-shadow:0 18px 50px rgba(0,0,0,.36); }
  .multi-picker-header { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:12px; }
  .multi-picker-header h2 { margin:0; font:700 18px var(--font-heading); }
  .multi-picker-header p { margin:4px 0 0; color:var(--text-muted); font-size:13px; }
  .multi-select-search { flex:none; width:100%; min-height:48px; margin-bottom:10px; }
  .multi-picker-list { min-height:0; overflow:auto; overscroll-behavior:contain; display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr)); gap:6px 12px; padding:2px; }
  .multi-picker-option-row { display:flex; align-items:center; gap:8px; }
  .multi-picker-option { min-width:0; height:100%; display:flex; flex:1; align-items:center; justify-content:center; width:100%; min-height:56px; padding:9px 12px; }
  .multi-picker-option-copy { display:grid; gap:3px; min-width:0; }
  .multi-picker-option-copy strong { font-size:15px; }
  .multi-picker-option-copy small { color:var(--text-muted); font-size:12px; }
  .multi-picker-empty { padding:16px; color:var(--text-muted); text-align:center; }
  .multi-picker-footer { display:flex; justify-content:flex-end; gap:8px; padding-top:12px; }
  .multi-picker-footer .btn { min-width:104px; min-height:48px; }
  @media (max-width:699px) {
    .multi-picker-backdrop { padding:0; align-items:end; }
    .multi-picker-dialog { max-height:94dvh; padding:16px 14px calc(14px + env(safe-area-inset-bottom, 0px)); border-radius:var(--radius-lg) var(--radius-lg) 0 0; }
    .multi-picker-option { min-height:60px; }
  }
</style>
