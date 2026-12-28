<script>
  import { tick, onDestroy } from 'svelte'
  import { t, locale } from '../../i18n/index.js'
  import {
    journals, saveJournals, flushJournals, editCampaign, notesProblem, exportNotesJson,
    journalConflicts, resolveJournalConflict,
  } from '../../stores/notes.js'
  import { askConfirm, showNotice } from '../../stores/dialog.js'
  import {
    createJournalIndex, resolveReferences, searchJournal, keyFor, sections, excerpt, fold, newItem,
    updateItem, deleteItem, linkEntries, unlinkEntries,
  } from '../../lib/journal.js'
  import Campaigns from '../notes/Campaigns.svelte'
  import JournalMap from '../notes/JournalMap.svelte'
  import JournalPrint from '../notes/JournalPrint.svelte'
  import JournalEntry from '../notes/JournalEntry.svelte'
  import JournalProfile from '../notes/JournalProfile.svelte'
  import Icon from '../notes/JournalIcon.svelte'
  import Clues from '../notes/Clues.svelte'

  onDestroy(flushJournals)
  const journalIndex = createJournalIndex()
  const tabs = [...sections, 'clues']
  const addLabel = { entries: 'newEntry', npcs: 'newNpc', places: 'newPlace' }
  const emptyLabel = { entries: 'noEntrySelected', npcs: 'noNpcSelected', places: 'noPlaceSelected' }
  const hint = { entries: 'createEntryHint', npcs: 'createNpcHint', places: 'createPlaceHint' }
  const deleteLabel = { entries: 'deleteEntryConfirm', npcs: 'deleteNpcConfirm', places: 'deletePlaceConfirm' }
  let kind = 'entries'
  let selected = {}
  let trail = []
  let query = ''
  let category = 'all'
  let overlay = ''
  let listOpen = false
  let panel = true
  let workspace
  let editor
  let activeId = $journals.activeId
  let resolving = false
  $: conflicted = $journals.campaigns.filter(c => $journalConflicts.includes(c.id))
  $: if (activeId !== $journals.activeId) reset($journals.activeId)
  $: campaign = $journals.campaigns.find(c => c.id === $journals.activeId)
  $: index = journalIndex(campaign, $t, $locale)
  $: node = kind === 'clues' ? null : index.nodes.get(selected[kind]) || index[kind][0]
  $: searching = !!query.trim()
  $: results = searching ? searchJournal(index, query) : index
  $: groups = category === 'all' ? tabs : [category]
  $: resultCount = groups.reduce((sum, group) => sum + results[group].length, 0)
  $: recent = index.entries[0] || index.npcs[0] || index.places[0]

  function reset(id) {
    activeId = id
    kind = 'entries'
    selected = {}
    trail = []
    listOpen = false
    clearSearch()
  }
  function clearSearch() {
    query = ''
    category = 'all'
  }
  function chooseTab(tab) {
    if (searching) category = tab
    else {
      kind = tab
      listOpen = false
      trail = []
    }
  }
  function savePosition() {
    trail = [...trail.slice(-49), { kind, key: node?.key, query, category,
      scroll: window.scrollY, bodyScroll: workspace?.querySelector('textarea')?.scrollTop || 0 }]
  }
  async function go(target, remember = true, mention = null) {
    overlay = ''
    if (remember && (searching || node?.key !== target.key)) savePosition()
    clearSearch()
    listOpen = false
    kind = target.kind
    selected = { ...selected, [kind]: target.key }
    await tick()
    if (workspace?.getBoundingClientRect().top < 0) workspace.scrollIntoView({ block: 'start' })
    if (mention) editor?.reveal(mention)
    const row = workspace?.querySelector('[aria-current="true"]')
    if (row && row.offsetParent) {
      const parent = row.parentElement
      const diff = row.getBoundingClientRect().top - parent.getBoundingClientRect().top
      if (diff < 0 || diff + row.offsetHeight > parent.clientHeight) parent.scrollTop += diff
    }
  }
  async function back() {
    const prev = trail.at(-1)
    trail = trail.slice(0, -1)
    kind = prev.kind
    selected = { ...selected, [kind]: prev.key }
    query = prev.query
    category = prev.category
    listOpen = false
    await tick()
    const area = workspace?.querySelector('textarea')
    if (area) area.scrollTop = prev.bodyScroll
    window.scrollTo(0, prev.scroll)
  }
  async function add(name = '') {
    const created = newItem(kind, campaign, name)
    const key = keyFor(kind, created.id)
    editCampaign(current => {
      const next = { ...current, [kind]: [created, ...current[kind]] }
      return kind === 'entries' ? resolveReferences(next) : next
    })
    await go({ key, kind }, false)
    workspace.querySelector('.heading')?.focus()
  }
  function createProfile(type, name, fields) {
    const profile = newItem(type, campaign, name)
    editCampaign(current => {
      const next = updateItem(current, 'entries', node.item.id, fields)
      return { ...next, [type]: [profile, ...next[type]] }
    })
  }
  function update(target, fields) {
    // Editing a session's date can reorder the directory. Keep the same editor open.
    if (kind === target.kind && selected[kind] !== target.key) selected = { ...selected, [kind]: target.key }
    editCampaign(current => updateItem(current, target.kind, target.item.id, fields))
  }
  const link = target => editCampaign(current => linkEntries(current, node.item.id, target.item.id))
  async function unlink(target) {
    const original = campaign
    if (await askConfirm($t('notes.confirmUnlink'), { confirmLabel: $t('notes.unlink') }) && original === campaign) {
      editCampaign(current => unlinkEntries(current, node.item.id, target.item.id))
    }
  }
  async function remove() {
    const original = campaign
    if (!await askConfirm($t('notes.' + deleteLabel[kind])) || original !== campaign) return
    trail = trail.filter(p => p.key !== node.key)
    editCampaign(current => deleteItem(current, kind, node.item.id))
    selected = { ...selected, [kind]: '' }
  }
  async function resolve(method) {
    if (method === 'remote' && !await askConfirm($t('notes.useRemoteConfirm'),
      { confirmLabel: $t('notes.useRemote') })) return
    resolving = true
    try {
      if (!await resolveJournalConflict(method)) await showNotice($t('notes.resolveFailed'))
    } finally { resolving = false }
  }
</script>

<div class="journal no-print" inert={resolving} aria-busy={resolving}>
  <header>
    <div class="identity">
      <h1>{$t('appSection.notes')}</h1>
      <button class="campaign" on:click={() => overlay = 'campaigns'} title={$t('notes.campaigns')} aria-haspopup="dialog">
        <span>{campaign.name || $t('notes.defaultCampaign')}</span><Icon name="down" size={16} />
      </button>
    </div>
    <div class="actions" role="group" aria-label={$t('notes.actions')}>
      <button class="tool map" disabled={!recent} on:click={() => overlay = 'map'}><Icon name="map" />{$t('notes.map')}</button>
      <button class="tool" aria-label={$t('notes.export')} title={$t('notes.export')} on:click={() => exportNotesJson(campaign)}><Icon name="export" /></button>
      <button class="tool" aria-label={$t('notes.print')} title={$t('notes.print')} on:click={() => window.print()}><Icon name="print" /></button>
    </div>
  </header>
  {#if $notesProblem}
    <div class="problem" role="alert">
      {$t('notes.' + $notesProblem)}
      {#if $notesProblem === 'saveError'}
        <button class="btn" on:click={() => saveJournals($journals)}>{$t('common.retry')}</button>
      {:else if $notesProblem === 'conflict'}
        {#if conflicted.length}
          <strong>{conflicted.map(c => c.name || $t('notes.defaultCampaign')).join(', ')}</strong>
          <button class="btn btn-accent keep-label" on:click={() => resolve('copy')}>{$t('notes.keepBoth')}</button>
        {/if}
        <button class="btn keep-label" on:click={() => resolve('remote')}>{$t('notes.useRemote')}</button>
      {/if}
    </div>
  {/if}
  <div class="bar">
    <div class="tabs" role="group" aria-label={$t(searching ? 'notes.filter' : 'notes.sections')}>
      {#each (searching ? ['all', ...tabs] : tabs) as tab}
        <button data-kind={tab} aria-pressed={(searching ? category : kind) === tab} on:click={() => chooseTab(tab)}>
          {#if tab !== 'all'}<Icon name={tab} size={17} />{/if}
          {$t('notes.' + tab)}
          {#if tab !== 'all'}<small>{results[tab].length}</small>{/if}
        </button>
      {/each}
    </div>
    <label class="search">
      <Icon name="search" size={17} />
      <input type="search" aria-label={$t('notes.search')} placeholder={$t('notes.search')} value={query}
        on:input={e => { if (!e.target.value.trim() || !searching) category = 'all'; query = e.target.value }}
        on:keydown={e => { if (e.key === 'Escape') clearSearch() }} />
    </label>
  </div>

  {#if searching}
    <section class="search-results card">
      <div class="result-head">
        <h2 aria-live="polite">{$t('notes.results')} · {resultCount}</h2>
        <button class="tool" on:click={clearSearch} aria-label={$t('notes.clear')}><Icon name="close" /></button>
      </div>
      {#if !resultCount}<p>{$t('notes.noResults')}</p>{/if}
      {#each groups as group}
        {#if results[group].length}
          <h3 data-kind={group}><Icon name={group} size={17} />{$t('notes.' + group)}</h3>
          {#each results[group] as result}
            {@const target = group === 'clues' ? result.source : result}
            <button class="result" on:click={() => go(target)}>
              <strong>{group === 'clues' ? result.text : target.label}</strong>
              <span>{target.meta}{group === 'clues' ? ' · ' + target.label : ''}</span>
              {#if target.content && group !== 'clues'}
                <span>{excerpt(target.content, fold(target.content).indexOf(fold(query)))}</span>
              {/if}
            </button>
          {/each}
        {/if}
      {/each}
    </section>
  {:else}
    {#if trail.length}
      <button class="tool back" on:click={back}>
        <Icon name="back" size={16} />
        <span>{trail.at(-1).query ? $t('notes.results') : index.nodes.get(trail.at(-1).key)?.label || $t('notes.' + trail.at(-1).kind)}</span>
      </button>
    {/if}
    {#if kind === 'clues'}
      <section class="card"><Clues items={index.clues} {go} {update} /></section>
    {:else if !node}
      <section class="empty card" data-kind={kind}>
        <div class="emblem"><Icon name={kind} size={34} /></div>
        <h2>{$t('notes.' + emptyLabel[kind])}</h2>
        <p>{$t('notes.' + hint[kind])}</p>
        <button class="btn btn-accent keep-label" on:click={() => add()}><Icon name="add" />{$t('notes.' + addLabel[kind])}</button>
      </section>
    {:else}
      <div class="workspace" bind:this={workspace}>
        <aside class="directory card" aria-label={$t('notes.' + kind)}>
          <div class="list-tools">
            <button class="tool show-list" aria-expanded={listOpen} on:click={() => listOpen = !listOpen}>
              <Icon name="list" />{$t('notes.list')} <Icon name="down" size={14} />
            </button>
            <button class="btn btn-accent keep-label" on:click={() => add()}><Icon name="add" />{$t('notes.' + addLabel[kind])}</button>
          </div>
          <div class="rows" class:listOpen>
            {#each index[kind] as n (n.key)}
              <button class="row-item" aria-current={node.key === n.key ? 'true' : undefined} on:click={() => go(n, false)}>
                {#if kind === 'entries'}<small>{n.meta}</small>{/if}
                <strong>{n.label}</strong>
                {#if n.content || (kind !== 'entries' && n.meta)}
                  <span>{kind === 'entries' ? excerpt(n.content) : n.meta || excerpt(n.content)}</span>
                {/if}
              </button>
            {/each}
          </div>
        </aside>
        {#key node.key}
          {#if kind === 'entries'}
            <JournalEntry bind:this={editor} {node} {index} {go} {update} {remove} {link} {unlink} {createProfile} bind:panel />
          {:else}
            <JournalProfile {node} {index} {go} {update} {remove} materialize={add} />
          {/if}
        {/key}
      </div>
    {/if}
  {/if}
  {#if overlay === 'campaigns'}
    <Campaigns close={() => overlay = ''} />
  {:else if overlay === 'map' && recent}
    <JournalMap {index} initial={node || recent} {go} close={() => overlay = ''} />
  {/if}
</div>

<JournalPrint {campaign} {index} />
<style>
  .journal {
    --line: color-mix(in srgb, var(--accent) 10%, var(--border));
    --tone: var(--ink);
    container: journal / inline-size;
  }
  .journal :global([data-kind="npcs"]) { --tone: color-mix(in srgb, var(--info) 68%, var(--text)); }
  .journal :global([data-kind="places"]) { --tone: color-mix(in srgb, var(--success) 60%, var(--text)); }
  .journal :global([data-kind="clues"]) { --tone: color-mix(in srgb, var(--warning) 56%, var(--text)); }
  .journal :global([data-kind="entries"]) { --tone: var(--ink); }
  .journal :global(.card) { min-width: 0; border-color: var(--line); border-radius: var(--radius-lg); }
  .journal :global(.paper) { padding: clamp(14px, 2cqi, 26px); }
  .journal :global(input.heading) {
    display: block; min-width: 0; width: 100%; padding: 5px 0; margin: 15px 0 14px; background: transparent;
    border: 0; font: 700 clamp(23px, 2.45cqi, 32px)/1.35 var(--font-title) !important; color: var(--text);
  }
  .journal :global(input.heading::placeholder) { color: var(--text-muted); opacity: .8; }
  .journal :global(button:disabled) { opacity: .45; cursor: default; }
  .journal :global(.tool), .campaign {
    border: 0; border-radius: var(--radius-sm); min-width: 36px; min-height: 36px; display: inline-flex;
    align-items: center; justify-content: center; cursor: pointer; gap: 6px; padding: 6px;
    color: var(--text-muted); background: transparent; font: 600 13px/1.4 var(--font-body);
  }
  .journal :global(.tool:hover:enabled), .campaign:hover { color: var(--ink); background: var(--selected-bg); }
  .journal :global(.danger:hover:enabled) { color: var(--danger); background: color-mix(in srgb, var(--danger) 9%, transparent); }
  header, .identity, .actions, .bar, .tabs, .tabs button, .search, .list-tools, .result-head, h3 {
    display: flex; align-items: center; gap: 8px; min-width: 0;
  }
  header, .bar, .result-head { justify-content: space-between; }
  header { gap: 12px; margin-bottom: 12px; }
  h1, h2 { margin: 0; font: 700 30px/1.25 var(--font-title); }
  h2 { font-size: 22px; }
  .identity { gap: 14px; }
  .campaign { min-width: 0; max-width: 40cqi; color: var(--ink); font-size: 14px; }
  .campaign span, .back span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .actions { flex-shrink: 0; gap: 3px; }
  .actions .tool { min-height: 40px; min-width: 40px; }
  .actions .map { border: 1px solid var(--line); background: var(--surface); padding: 6px 12px; margin-right: 4px; color: var(--ink); }
  .bar { border-bottom: 1px solid var(--line); margin-bottom: 18px; gap: 12px; }
  .tabs { gap: 2px; }
  .tabs button {
    justify-content: center; gap: 6px; padding: 12px 13px; font: 600 14px var(--font-body); cursor: pointer;
    margin-bottom: -1px; border: 0; border-bottom: 3px solid transparent; background: none; color: var(--text-muted);
  }
  .tabs button:hover, .tabs button[aria-pressed="true"] { color: var(--tone); }
  .tabs button[aria-pressed="true"] { border-color: var(--tone); }
  .tabs small { font-size: 11px; background: color-mix(in srgb, currentColor 9%, transparent); padding: 2px 6px; border-radius: var(--radius-sm); }
  .search { border: 1px solid var(--line); padding-left: 11px; width: clamp(188px, 27cqi, 340px); color: var(--text-muted); background: var(--surface); border-radius: var(--radius); margin-bottom: 8px; }
  .search:focus-within { outline: 2px solid var(--accent); }
  .search input { flex: 1; background: transparent; border: none; padding: 5px 6px 5px 0; outline: none; min-height: 38px; min-width: 0; font-size: 14px; }
  .back { margin: -8px 0 8px; max-width: 100%; }
  .workspace { display: grid; grid-template-columns: clamp(202px, 24%, 300px) minmax(0, 1fr); align-items: start; gap: 14px; scroll-margin-top: 55px; }
  .directory { padding: 10px; }
  .list-tools { margin-bottom: 8px; }
  .list-tools .btn { flex: 1; padding-inline: 8px; }
  .list-tools .show-list { display: none; }
  .rows { max-height: max(280px, calc(100dvh - 260px)); overflow: auto; overscroll-behavior: contain; }
  .row-item, .result {
    display: grid; gap: 4px; width: 100%; padding: 13px 12px; background: transparent; text-align: left;
    border: none; border-radius: 8px; color: var(--text); font: 14px/1.4 var(--font-body); cursor: pointer; overflow-wrap: anywhere;
  }
  .row-item + .row-item { margin-top: 3px; }
  .row-item:hover, .result:hover { background: var(--surface-2); }
  .row-item[aria-current="true"] { background: var(--selected-bg); box-shadow: inset 3px 0 var(--accent); }
  .row-item[aria-current="true"] small { color: var(--ink); }
  .row-item small { color: var(--text-muted); font: 600 12px var(--font-body); }
  .row-item span, .result span { font-size: 13px; color: var(--text-muted); }
  .row-item strong, .row-item span { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .search-results { padding: 18px; }
  h3 { margin: 20px 0 5px; font-size: 15px; color: var(--tone); }
  .result { border-top: 1px solid var(--line); border-radius: 0; }
  .empty { padding: clamp(32px, 8cqi, 100px) 20px; text-align: center; }
  .emblem { width: 68px; height: 68px; margin: 0 auto 20px; display: grid; place-items: center; border-radius: 50%; color: var(--tone); background: color-mix(in srgb, var(--tone) 9%, var(--surface)); }
  p { color: var(--text-muted); font: 14px/1.6 var(--font-body); }
  .empty p { margin: 10px auto 22px; max-width: 420px; }
  .problem { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; color: var(--danger); font-size: 14px; line-height: 1.5; }
  .problem strong { overflow-wrap: anywhere; }
  @container journal (max-width: 840px) {
    .bar { flex-direction: column-reverse; gap: 4px; }
    .search { width: 100%; margin-bottom: 0; }
    .tabs { width: 100%; justify-content: space-between; }
    .tabs button { padding-inline: 6px; flex: auto; }
  }
  @container journal (max-width: 660px) {
    .workspace { grid-template-columns: minmax(0, 1fr); gap: 10px; }
    .directory { padding: 6px; }
    .list-tools { margin: 0; }
    .list-tools .show-list { display: flex; flex: 1; }
    .rows { max-height: 38dvh; margin-top: 8px; }
    .rows:not(.listOpen) { display: none; }
    .bar { margin-bottom: 12px; }
    .tabs button { padding: 10px 4px; font-size: 13px; gap: 4px; }
    .tabs button :global(svg) { display: none; }
    .identity { flex-direction: column; align-items: flex-start; gap: 0; }
    h1 { font-size: 24px; }
    .campaign { padding: 0; max-width: 100%; min-height: 26px; font-size: 13px; }
    .actions { gap: 0; }
    .actions .map { padding-inline: 7px; }
  }
  @container journal (max-width: 425px) {
    .tabs { flex-wrap: wrap; }
    .tabs button { min-width: 0; }
    .tabs small { padding-inline: 3px; }
    .list-tools .btn { flex: 1.5; font-size: 12px; }
  }
  @container journal (max-width: 350px) {
    .tabs small { display: none; }
    .tabs button { font-size: 12px; }
    .actions .map { font-size: 12px; }
  }
</style>
