<script>
  import { onMount } from 'svelte'
  import { t, format } from '../../i18n/index.js'
  import { loadSpells } from '../../lib/dataAccess.js'
  import { buildReferenceEntries, filterReference, REFERENCE_TYPES, REFERENCE_OVERVIEWS } from '../../lib/reference.js'

  export let initialType = 'all'
  export let initialQuery = ''
  export let initialEntryId = ''
  export let detailOnly = false
  export let detailDescription = ''

  const PAGE_SIZE = 40
  let spells = []
  let query = initialQuery
  let type = initialType
  let limit = PAGE_SIZE
  let selected = null

  onMount(async () => {
    spells = await loadSpells()
    if (initialEntryId) {
      const entry = buildReferenceEntries(spells, $t).find((entry) => entry.id === initialEntryId) ?? null
      selected = entry && detailDescription ? { ...entry, description: detailDescription } : entry
    }
  })

  $: entries = buildReferenceEntries(spells, $t)
  $: results = filterReference(entries, { query, type })
  $: visible = results.slice(0, limit)
  $: overview = type === 'all' ? null : REFERENCE_OVERVIEWS[type]
  // ogni nuova ricerca riparte dalla prima pagina di risultati
  $: query, type, (limit = PAGE_SIZE)
</script>

<div class="reference">
  {#if selected}
    {#if !detailOnly}
      <button type="button" class="btn reference-back" on:click={() => selected = null}>
        ← {format($t('reference.backToCategory'), { category: $t(`reference.types.${selected.type}`) })}
      </button>
    {/if}
    <article class="reference-detail">
      {#if detailOnly}
        {#if selected.description}
          <p class="reference-description">{selected.description}</p>
        {:else}
          <p class="reference-description note-empty">{$t('common.noDescription')}</p>
        {/if}
      {:else}
        <nav class="reference-breadcrumb" aria-label={$t('reference.breadcrumb')}>
          <span>{$t('appSection.encyclopedia')}</span><span aria-hidden="true">›</span>
          <span>{$t(`reference.types.${selected.type}`)}</span><span aria-hidden="true">›</span>
          <strong>{selected.name}</strong>
        </nav>
        <header class="reference-detail-head">
          <p class="reference-sub">{selected.subtitle}{#if selected.page} · {$t('reference.page')} {selected.page}{/if}</p>
          <h2>{selected.name}</h2>
        </header>
        {#if selected.fields.length}
          <dl class="reference-fields">
            {#each selected.fields as field}
              <dt>{field.label}</dt><dd>{field.value}</dd>
            {/each}
          </dl>
        {/if}
        {#if selected.description}
          <p class="reference-description">{selected.description}</p>
        {/if}
        {#if selected.sections?.length}
          <div class="reference-sections">
            {#each selected.sections as section}
              <details class="reference-section">
                <summary>{section.title}</summary>
                {#if section.fields?.length}
                  <dl class="reference-fields level-fields">
                    {#each section.fields as field}
                      <dt>{field.label}</dt><dd>{field.value}</dd>
                    {/each}
                  </dl>
                {/if}
                {#if section.description}<p class="reference-description">{section.description}</p>{/if}
                {#if section.children?.length}
                  <div class="reference-children">
                    {#each section.children as child}
                      <section class="reference-child">
                        <h4>{child.title}</h4>
                        {#if child.description}<p class="reference-description">{child.description}</p>{/if}
                      </section>
                    {/each}
                  </div>
                {/if}
              </details>
            {/each}
          </div>
        {/if}
        {#if !selected.description && !selected.fields.length && !selected.sections?.length}
          <p class="reference-description note-empty">{$t('common.noDescription')}</p>
        {/if}
      {/if}
    </article>
  {:else}
    <div class="reference-controls">
      <input
        class="field reference-search" type="search" bind:value={query} autocomplete="off" enterkeyhint="search"
        placeholder={$t('reference.search')} aria-label={$t('reference.search')}
      />
      <select class="category" aria-label={$t('reference.filter')} bind:value={type}>
        {#each ['all', ...REFERENCE_TYPES] as value}
          <option {value}>{$t(`reference.types.${value}`)}</option>
        {/each}
      </select>
      <div class="chips" role="group" aria-label={$t('reference.filter')}>
        {#each ['all', ...REFERENCE_TYPES] as value}
          <button type="button" class="chip" class:active={type === value} aria-pressed={type === value} on:click={() => type = value}>
            {$t(`reference.types.${value}`)}
          </button>
        {/each}
      </div>
    </div>

    {#if overview}
      <article class="reference-overview">
        <p class="reference-page-range">{overview.pages}</p>
        <h2>{overview.title}</h2>
        <p class="reference-overview-intro">{overview.introduction}</p>
        <div class="overview-sections">
          {#each overview.sections as section}
            <section>
              <h3>{section.title}</h3>
              <p>{section.text}</p>
            </section>
          {/each}
        </div>
      </article>
    {/if}

    <p class="reference-count" role="status">{format($t('reference.count'), { count: results.length })}</p>

    <ul class="reference-list">
      {#each visible as item (item.id)}
        <li>
          <button type="button" class="reference-item" on:click={() => selected = item}>
            <span class="reference-name">{item.name}</span>
            <span class="reference-sub">{item.subtitle}</span>
          </button>
        </li>
      {/each}
    </ul>

    {#if results.length > visible.length}
      <button type="button" class="btn reference-more" on:click={() => limit += PAGE_SIZE}>
        {format($t('reference.more'), { count: results.length - visible.length })}
      </button>
    {:else if results.length === 0}
      <p class="reference-empty">{$t('reference.empty')}</p>
    {/if}
  {/if}
</div>

<style>
  .reference { container-type: inline-size; overflow-wrap: anywhere; display: flex; flex-direction: column; gap: 10px; min-width: 0; }
  .reference-controls { position: sticky; top: var(--sticky-top, 0px); z-index: 2; display: grid; gap: 8px; min-width: 0; padding: 14px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); box-shadow: var(--shadow); }
  .reference-search { width: 100%; min-width: 0; font-size: 16px; min-height: 44px; }
  .category { display: none; min-width: 0; }
  .chips { display: flex; gap: 6px; min-width: 0; max-width: 100%; overflow-x: auto; padding-bottom: 4px; scrollbar-width: none; -webkit-overflow-scrolling: touch; }
  .chips::-webkit-scrollbar { display: none; }
  .chip {
    flex: none; min-height: 36px; padding: 0 14px; border: 1px solid var(--border); border-radius: var(--radius-pill);
    background: var(--surface); color: var(--text); font: inherit; font-size: 13px; cursor: pointer;
  }
  .chip.active { background: var(--accent); border-color: var(--accent); color: var(--accent-text); }
  .reference-count { margin: 0; font-size: 12px; color: var(--text-muted); }
  .reference-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
  .reference-item {
    display: flex; flex-direction: column; align-items: flex-start; gap: 2px; width: 100%; min-height: 52px;
    padding: 8px 12px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface);
    color: var(--text); font: inherit; text-align: left; cursor: pointer;
  }
  .reference-item:hover { border-color: var(--accent); }
  .reference-name { font-weight: 600; }
  .reference-sub { font-size: 12px; color: var(--text-muted); }
  .reference-more { align-self: center; }
  .reference-empty { text-align: center; color: var(--text-muted); }
  .reference-overview, .reference-detail { min-width: 0; padding: 18px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); }
  .reference-page-range { margin: 0 0 4px; color: var(--text-muted); font-size: 12px; }
  .reference-overview h2, .reference-detail h2 { margin: 0 0 10px; font-family: var(--font-heading); }
  .reference-overview-intro { margin: 0 0 16px; line-height: 1.6; }
  .overview-sections { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 250px), 1fr)); gap: 12px; }
  .overview-sections section { padding: 12px; border: 1px solid var(--border); border-radius: var(--radius); }
  .overview-sections h3 { margin: 0 0 6px; font-size: 15px; }
  .overview-sections p { margin: 0; color: var(--text-muted); line-height: 1.5; }
  .reference-back { align-self: flex-start; }
  .reference-breadcrumb { display: flex; flex-wrap: wrap; gap: 7px; margin-bottom: 18px; color: var(--text-muted); font-size: 12px; }
  .reference-breadcrumb strong { color: var(--text); }
  .reference-detail-head { margin-bottom: 14px; }
  .reference-detail-head .reference-sub { margin: 0 0 4px; }
  .reference-fields { display: grid; grid-template-columns: fit-content(40%) minmax(0, 1fr); gap: 6px 14px; margin: 12px 0; }
  .reference-fields dt { color: var(--text-muted); font-size: 13px; }
  .reference-fields dd { margin: 0; }
  .reference-description { white-space: pre-line; line-height: 1.5; }
  .reference-sections { display: grid; gap: 8px; margin-top: 18px; }
  .reference-section { border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); }
  .reference-section summary { padding: 12px 14px; cursor: pointer; font-weight: 600; }
  .reference-section[open] summary { border-bottom: 1px solid var(--border); }
  .reference-section > .reference-description, .reference-section > .reference-fields, .reference-children { margin: 12px 14px; }
  .reference-children { display: grid; gap: 12px; }
  .reference-child h4 { margin: 0 0 4px; font-size: 14px; }
  .reference-child p { margin: 0; }
  .level-fields { padding-top: 2px; }
  @container (min-width: 560px) {
    .reference-controls { grid-template-columns: minmax(0, 1fr) minmax(180px, 36%); }
    .chips { display: none; }
    .category { display: block; font-size: 15px; }
    .reference-list { grid-template-columns: repeat(2, 1fr); }
  }
  @container (min-width: 880px) {
    .reference-list { grid-template-columns: repeat(3, 1fr); }
  }
</style>
