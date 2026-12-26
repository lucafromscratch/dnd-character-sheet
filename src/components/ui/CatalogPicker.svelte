<script>
  import { createEventDispatcher } from 'svelte'
  import { t, format } from '../../i18n/index.js'
  import SourceBadges from './SourceBadges.svelte'
  import Modal from './Modal.svelte'
  import ManualInfoButton from './ManualInfoButton.svelte'

  export let title
  export let placeholder
  export let query
  export let results
  export let addedNames
  export let count
  export let describe
  export let owned
  export let loading = false
  export let repeatable = false
  export let chooseOne = false
  export let filtered = true

  const dispatch = createEventDispatcher()
  const pageSize = 60
  let limit = pageSize
  let list
  $: if (results) {
    limit = pageSize
    if (list) list.scrollTop = 0
  }
  $: visible = results.slice(0, limit)
</script>

<Modal wide catalog {title} on:close>
  <div class="picker" class:filtered>
    <input type="search" bind:value={query} {placeholder} aria-label={placeholder} />
    {#if filtered}<div class="filters"><slot /></div>{/if}
    <div class="results" bind:this={list}>
      <ul>
        {#each visible as item (item.kind + ':' + item.id)}
          {@const selected = owned.has(item.kind + ':' + item.id)}
          <li class="split-option">
            <button type="button" class="row pick" class:selected
              disabled={!repeatable && selected} on:click={() => dispatch('add', item)}>
              <span class="name">{item.name} <SourceBadges sources={item.sources} /></span>
              <span class="meta">{describe(item)}</span>
              <span class="state" aria-hidden="true">{chooseOne ? '›' : selected && !repeatable ? '✓' : '+'}</span>
            </button>
            <ManualInfoButton reference={{ type: item.kind, id: item.id }} name={item.name} />
          </li>
        {/each}
      </ul>
      {#if results.length > visible.length}
        <button type="button" class="btn more" on:click={() => limit += pageSize}>{format($t('reference.more'), { count: results.length - visible.length })}</button>
      {:else if !results.length}
        <p role="status">{$t(loading ? 'wizard.spellsLoading' : 'reference.empty')}</p>
      {/if}
    </div>
  </div>
  <div class="footer">
    {#if count}
      <p role="status">{format($t('common.selectedItems'), { count })} · {addedNames.join(', ')}</p>
    {/if}
    <button type="button" class="btn" class:btn-accent={!chooseOne} on:click={() => dispatch('close')}>{$t(chooseOne ? 'common.cancel' : 'spells.pickerDone')}</button>
  </div>
</Modal>

<style>
  .picker { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto minmax(100px, 1fr); gap: 10px; min-height: 0; flex: 1; }
  input { width: 100%; min-height: 46px; font-size: 16px; }
  .filters { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr)); gap: 8px; align-items: start; max-height: 38dvh; padding: 3px; margin: -3px; overflow: auto; }
  .picker:not(.filtered) { grid-template-rows: auto minmax(100px, 1fr); }
  .results { overflow: auto; overscroll-behavior: contain; padding: 4px; margin: -4px; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr)); gap: 8px; }
  .row { display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: 'name state' 'meta state'; gap: 3px 8px; align-items: center; min-height: 60px; padding: 8px 12px; text-align: left; }
  .row:disabled { opacity: 1; }
  .name { grid-area: name; font: 600 15px var(--font-body); }
  .meta { grid-area: meta; color: var(--text-muted); font-size: 12px; }
  .state { grid-area: state; color: var(--accent); font-weight: 700; font-size: 18px; }
  .row:disabled .state { color: var(--success); }
  .more { margin-top: 12px; }
  p { color: var(--text-muted); }
  .footer { margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--border); }
  .footer p { max-height: 12dvh; margin: 0 0 8px; overflow: auto; font-size: 13px; }
  .footer .btn { width: 100%; min-height: 50px; }
  @media (max-height: 550px) {
    .picker { flex: none; grid-template-rows: auto auto minmax(180px, 45dvh); }
  }
</style>
