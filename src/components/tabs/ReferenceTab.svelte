<script>
  import { tick, onMount, createEventDispatcher } from 'svelte'
  import { t, format } from '../../i18n/index.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { formatDistance } from '../../lib/distance.js'
  import { filterReference, REFERENCE_TYPES, REFERENCE_OVERVIEWS } from '../../lib/reference.js'
  import { manualCatalog, manualPage } from '../ui/manual.js'
  import { customLibrary } from '../../stores/customLibrary.js'
  import { customCount } from '../../lib/customContent.js'
  import SourceFilter from '../ui/SourceFilter.svelte'
  import SourceBadges from '../ui/SourceBadges.svelte'
  import Choice from '../ui/Choice.svelte'
  import CloseButton from '../ui/CloseButton.svelte'
  import RuleIcon from '../ui/RuleIcon.svelte'
  import ReferenceArticle from './ReferenceArticle.svelte'

  export let initial = {}
  export let panel = false

  const dispatch = createEventDispatcher()
  const pageSize = 40
  let root
  let toolbar
  let query = ''
  let source = ''
  let type = initial.type ?? 'all'
  let limit = pageSize
  let page = manualPage(manualCatalog($t).index, initial)
  let history = []
  $: catalog = manualCatalog($t, $customLibrary)
  $: selected = page && (page.article ?? catalog.index.get(page.key))
  $: results = filterReference(catalog.entries, { query, type, source })
  $: visible = results.slice(0, limit)
  $: overview = type !== 'all' && REFERENCE_OVERVIEWS[type]
  $: query, type, source, (limit = pageSize)

  function scroller() {
    return panel ? root.parentElement : document.scrollingElement
  }

  async function position(previous) {
    await tick()
    if (!root) return
    if (previous) {
      for (const section of root.querySelectorAll('details[data-section]')) {
        section.open = previous.sections.includes(section.dataset.section)
      }
    }

    const scroll = scroller()
    const target = root.querySelector('[data-target]')
    const offset = target ? target.getBoundingClientRect().top - root.getBoundingClientRect().top - toolbar.offsetHeight - 14 : 0
    // Anche l’ultimo tratto deve poter arrivare appena sotto la barra fissa.
    root.style.minHeight = panel && target ? `calc(100dvh + ${offset}px)` : ''
    scroll.scrollTop = previous?.top ?? offset
    const trigger = previous?.focus && [...root.querySelectorAll('[data-ref]')].find(node => node.dataset.ref === previous.focus)
    const focus = trigger || target || root.querySelector('.reference-detail h2, .reference-search')
    focus?.focus({ preventScroll: true })
  }

  onMount(() => { if (page) position() })

  async function navigate(key) {
    const next = manualPage(catalog.index, key)
    if (!next) return
    history = [...history, {
      page, top: scroller().scrollTop,
      focus: document.activeElement?.dataset.ref,
      sections: [...root.querySelectorAll('details[open]')].map(node => node.dataset.section),
    }]
    page = next
    await position()
  }

  function back() {
    const previous = history.at(-1)
    history = history.slice(0, -1)
    page = previous.page
    position(previous)
  }

  function showIndex() {
    const previous = history.find(item => !item.page)
    history = []
    page = null
    if (!previous) {
      type = 'all'
      query = ''
    }
    position(previous)
  }
</script>

<div class="reference" class:panel bind:this={root}>
  {#if panel || page}
    <div class="manual-bar" bind:this={toolbar}>
      {#if history.length}
        <button type="button" class="nav-link reference-back" on:click={back}>
          <span aria-hidden="true">←</span> {$t('reference.back')}
        </button>
      {:else}
        <strong><RuleIcon /> <span>{page?.anchor ? selected.name : $t('appSection.encyclopedia')}</span></strong>
      {/if}
      {#if page}
        <button type="button" class="nav-link index" on:click={showIndex}>
          <RuleIcon type="rule" size={17} /> {$t('reference.index')}
        </button>
      {/if}
      {#if panel}<CloseButton on:click={() => dispatch('close')} />{/if}
    </div>
  {/if}

  {#if selected}
    {#key page.key}
      <ReferenceArticle entry={selected} {page} index={catalog.index}
        on:select={event => page = { ...page, choices: event.detail }}
        on:navigate={event => navigate(event.detail)} />
    {/key}
  {:else}
    <div class="library">
      <div class="reference-controls">
        <input class="field reference-search" type="search" bind:value={query} autocomplete="off" enterkeyhint="search"
          placeholder={$t('reference.search')} aria-label={$t('reference.search')} />
        <Choice compact label={$t('reference.filter')} value={type}
          options={['all', ...REFERENCE_TYPES].map(value => ({ value, label: $t(`reference.types.${value}`) }))}
          on:change={event => type = event.detail} />
        <SourceFilter bind:source custom={!!customCount($customLibrary)} />
      </div>
      {#if overview && !query.trim() && !source}
        <details class="overview" data-section="overview">
          <summary>{overview.title} <small>{overview.pages}</small></summary>
          <p>{overview.introduction}</p>
          {#each overview.sections as section}
            <h3>{section.title}</h3>
            <p>{section.text}</p>
          {/each}
        </details>
      {/if}
      <p class="count" role="status">{format($t('reference.count'), { count: results.length })}</p>
      <ul class="reference-list">
        {#each visible as item (item.id)}
          <li>
            <button type="button" class="reference-item" data-ref={item.id} on:click={() => navigate(item.id)}>
              <span class="icon"><RuleIcon type={item.type} /></span>
              <span class="copy">
                <strong>{item.name} <SourceBadges sources={item.sources} /></strong>
                <small>{formatDistance(item.subtitle, $distanceUnit)}</small>
              </span>
              <span aria-hidden="true">›</span>
            </button>
          </li>
        {/each}
      </ul>
      {#if results.length > visible.length}
        <button type="button" class="btn reference-more" on:click={() => limit += pageSize}>
          {format($t('reference.more'), { count: results.length - visible.length })}
        </button>
      {:else if !results.length}
        <p>{$t('reference.empty')}</p>
      {/if}
    </div>
  {/if}
</div>

<style>
  .reference { --ink: color-mix(in srgb, var(--accent) 72%, var(--text)); --page-padding: clamp(16px, 5%, 32px); container-type: inline-size; min-width: 0; overflow-wrap: anywhere; }
  .manual-bar, .manual-bar strong, .nav-link { display: flex; align-items: center; gap: 8px; }
  .manual-bar { padding: 8px 0; position: sticky; top: 0; z-index: 4; background: var(--bg); }
  .panel .manual-bar { padding: calc(10px + env(safe-area-inset-top, 0px)) var(--page-padding) 10px; background: var(--surface); border-bottom: 1px solid var(--border); }
  .manual-bar strong, .reference-back { margin-right: auto; }
  .manual-bar strong { font-size: 15px; min-width: 0; }
  .manual-bar strong span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .manual-bar strong :global(svg) { flex-shrink: 0; }
  .nav-link { min-height: 44px; padding: 0 8px; border: 0; background: transparent; color: var(--ink); font: 600 14px var(--font-body); cursor: pointer; border-radius: var(--radius); }
  .nav-link:hover { background: var(--selected-bg); }
  .library { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .panel .library { padding: 20px var(--page-padding) calc(24px + env(safe-area-inset-bottom, 0px)); }
  .reference-controls { display: grid; align-items: start; gap: 8px; min-width: 0; }
  .reference-search { width: 100%; min-width: 0; font-size: 16px; min-height: 46px; }
  .count, small { margin: 0; color: var(--text-muted); font: 400 13px/1.45 var(--font-body); }
  .reference-list { list-style: none; margin: 0; padding: 0; display: grid; align-items: stretch; grid-template-columns: repeat(auto-fill, minmax(min(275px, 100%), 1fr)); gap: 8px; }
  .reference-item { display: flex; align-items: center; gap: 12px; height: 100%; width: 100%; min-height: 68px; padding: 10px 12px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); color: var(--text); font: 400 15px var(--font-body); text-align: left; cursor: pointer; }
  .copy { display: grid; gap: 3px; flex: 1; }
  .icon { display: grid; place-items: center; border-radius: 50%; width: 36px; height: 36px; color: var(--ink); background: var(--selected-bg); }
  .reference-item:hover { border-color: var(--accent); }
  .reference-item > span:last-child { color: var(--ink); font-size: 22px; }
  .overview { padding: 0 14px; background: var(--surface-2); border-radius: var(--radius); }
  summary { cursor: pointer; padding: 14px 0; font-weight: 600; }
  .overview p { font-size: 15px; line-height: 1.6; }
  .overview h3 { font-size: 16px; }
  @container (min-width: 560px) { .reference-controls { grid-template-columns: minmax(0, 1fr) minmax(180px, 36%); } }
</style>
