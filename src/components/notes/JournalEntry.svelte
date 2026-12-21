<script>
  import { tick } from 'svelte'
  import { t, format } from '../../i18n/index.js'
  import { fold } from '../../lib/journal.js'
  import Modal from '../ui/Modal.svelte'
  import Icon from './JournalIcon.svelte'
  import NoteBody from './NoteBody.svelte'
  import Clues from './Clues.svelte'

  export let node
  export let index
  export let go
  export let update
  export let remove
  export let link
  export let unlink
  export let createProfile
  export let panel

  let picker = false
  let query = ''
  let searchInput
  let choices = []
  let sidebar
  let body
  export function reveal(key) { body.reveal(key) }
  $: entry = node.item
  $: at = index.sessions.findIndex(n => n.key === node.key)
  $: neighbors = [...node.neighbors.keys()].map(key => index.nodes.get(key))
  $: profiles = neighbors.filter(n => n.kind !== 'entries')
  $: linked = neighbors.filter(n => n.kind === 'entries')
  $: available = index.entries.filter(n => n.key !== node.key && !node.neighbors.has(n.key))
  $: candidates = available.filter(n => fold(n.label + ' ' + n.meta).includes(fold(query)))
  const change = fields => update(node, fields)
  function openTargets(targets) {
    if (targets.length === 1) go(targets[0])
    else choices = targets
  }
  async function pick() {
    query = ''
    picker = true
    await tick()
    searchInput?.focus()
  }
  async function toggle() {
    panel = !panel
    await tick()
    if (panel && sidebar && sidebar.getBoundingClientRect().top > window.innerHeight * .55) {
      sidebar.scrollIntoView({ block: 'start' })
    }
  }
</script>

<div class="entry-layout" class:expanded={panel}>
  <article class="paper card">
    <div class="meta">
      <select aria-label={$t('notes.entryType')} value={entry.type} on:change={e => change({ type: e.target.value })}>
        {#each ['session', 'chapter', 'day'] as type}
          <option value={type}>{$t('notes.type_' + type)}</option>
        {/each}
      </select>
      {#if entry.type === 'session'}
        <input type="number" min="0" step="1" class="number" aria-label={$t('notes.number')} title={$t('notes.number')} placeholder="#"
          value={entry.number} on:input={e => change({ number: e.target.value })} />
      {/if}
      <input type="date" aria-label={$t('notes.date')} title={$t('notes.date')} value={entry.date} on:input={e => change({ date: e.target.value })} />
      <button class="tool danger" aria-label={$t('common.delete')} title={$t('common.delete')} on:click={remove}><Icon name="trash" size={17} /></button>
    </div>

    <input class="heading" aria-label={$t('notes.entryTitle')} value={entry.title}
      on:input={e => change({ title: e.target.value })} placeholder={$t('notes.' + entry.type + 'TitlePlaceholder')} />
    <div class="rule"></div>
    <NoteBody bind:this={body} {node} {index} {change} {openTargets} {createProfile} />
    <div class="foot">
      {#if at >= 0}
        <div class="arrows">
          {#each [1, -1] as step}
            {@const dest = index.sessions[at + step]}
            {@const label = $t(step > 0 ? 'notes.previousSession' : 'notes.nextSession')}
            <button class="tool" aria-label={label} disabled={!dest} title={dest ? label + ' · ' + dest.label : label} on:click={() => go(dest)}>
              <Icon name={step > 0 ? 'prev' : 'next'} />
            </button>
          {/each}
        </div>
      {/if}
      <button class="tool toggle" aria-expanded={panel} title={$t(panel ? 'notes.hidePanel' : 'notes.showPanel')} on:click={toggle}>
        <Icon name="panel" size={17} />{$t('notes.related')} · {neighbors.length}
      </button>
    </div>
  </article>
  {#if panel}
    <aside class="context card" aria-label={$t('notes.related')} bind:this={sidebar}>
      <section>
        <h3><Icon name="link" />{$t('notes.relatedNotes')}</h3>
        {#each linked as n (n.key)}
          <div class="pair">
            <button class="reference" on:click={() => go(n)}><small>{n.meta}</small>{n.label}</button>
            <button class="tool" title={$t('notes.unlink')} aria-label={format($t('notes.removeLink'), { name: n.label })} on:click={() => unlink(n)}><Icon name="close" size={16} /></button>
          </div>
        {/each}
        <button class="add-link" on:click={pick}><Icon name="add" size={16} />{$t('notes.addLink')}</button>
      </section>
      <section>
        <h3>{$t('notes.mentions')}</h3>
        {#each profiles as n (n.key)}
          <button class="profile" data-kind={n.kind} on:click={() => go(n)}>
            <Icon name={n.kind} size={17} /><span>{n.label}</span><Icon name="next" size={15} />
          </button>
        {:else}
          <p>{$t('notes.noMentions')}</p>
        {/each}
      </section>
      <section data-kind="clues">
        <h3><Icon name="clues" size={17} />{$t('notes.clues')}</h3>
        <Clues source={node} {update} {go} />
      </section>
    </aside>
  {:else}
    <button class="add-link" on:click={pick}><Icon name="link" />{$t('notes.addLink')}</button>
  {/if}
</div>

{#if picker}
  <Modal title={$t('notes.addLink')} on:close={() => picker = false}>
    <input type="search" class="fill" bind:this={searchInput} bind:value={query} aria-label={$t('notes.findLink')} placeholder={$t('notes.findLink')} />
    <div class="options">
      {#each candidates as n (n.key)}
        <button class="reference pick" on:click={() => { link(n); picker = false; panel = true }}>
          <small>{n.meta}</small>{n.label}
        </button>
      {:else}
        <p>{available.length ? $t('common.noOptions') : $t('notes.noneToLink')}</p>
      {/each}
    </div>
  </Modal>
{/if}

{#if choices.length}
  <Modal title={$t('notes.chooseProfile')} on:close={() => choices = []}>
    <div class="options">
      {#each choices as n}
        <button class="profile pick" data-kind={n.kind} on:click={() => go(n)}>
          <Icon name={n.kind} />{n.label} · {n.meta || $t('notes.' + n.kind)}
        </button>
      {/each}
    </div>
  </Modal>
{/if}

<style>
  .entry-layout { display: grid; align-items: start; gap: 14px; grid-template-columns: minmax(0, 1fr); }
  @container journal (min-width: 965px) {
    .expanded { grid-template-columns: minmax(0, 1fr) clamp(232px, 24%, 300px); }
  }
  .meta, .foot, .arrows, .pair, h3, .add-link, .profile { display: flex; align-items: center; gap: 6px; min-width: 0; }
  .meta { flex-wrap: wrap; gap: 4px; }
  .meta input, select {
    min-width: 0; min-height: 36px; font-size: 13px; padding: 5px 6px; border: 1px solid transparent;
    background: transparent; color: var(--text-muted);
  }
  .meta select, .meta .number {
    color: var(--ink); font-weight: 650; background: color-mix(in srgb, var(--accent) 8%, var(--surface));
  }
  .number { width: 58px; text-align: center; }
  .meta input:is(:focus, :hover), select:is(:focus, :hover) { border-color: var(--border-strong); }
  .meta button { margin-left: auto; }
  .rule { margin-bottom: 5px; height: 1px; background: var(--line); display: grid; place-items: center; }
  .rule::before { content: ''; width: 6px; height: 6px; transform: translateY(-2.5px) rotate(45deg); background: var(--ink); box-shadow: 0 0 0 6px var(--surface); }
  .foot { margin-top: 16px; padding-top: 10px; border-top: 1px solid var(--line); flex-wrap: wrap; }
  .arrows { gap: 4px; }
  .toggle { margin-left: auto; font-size: 13px; gap: 6px; padding: 0 6px; }
  .toggle[aria-expanded="true"] { color: var(--ink); }
  .context { scroll-margin-block: 12px; }
  section { padding: 16px; }
  section + section { border-top: 1px solid var(--line); }
  h3 { margin: 0 0 10px; font: 700 17px/1.35 var(--font-title); gap: 8px; }
  h3 :global(svg) { color: var(--tone, var(--ink)); }
  .add-link, .reference, .profile { width: 100%; color: var(--text); background: transparent; border: 0; cursor: pointer; font: 600 14px/1.4 var(--font-body); text-align: left; overflow-wrap: anywhere; border-radius: var(--radius-sm); }
  .reference { display: grid; gap: 2px; padding: 6px 2px; min-width: 0; }
  .reference:hover, .profile:hover, .add-link:hover { background: var(--selected-bg); }
  .reference small, p { color: var(--text-muted); font: 400 12px/1.5 var(--font-body); }
  p { margin: 6px 0; font-size: 13px; }
  .add-link { justify-content: center; color: var(--ink); min-height: 40px; margin-top: 8px; padding: 7px; font-size: 13px; border: 1px dashed color-mix(in srgb, var(--accent) 45%, var(--border)); }
  .profile { padding: 6px 2px; min-height: 38px; gap: 8px; color: var(--tone); }
  .profile span { flex: 1; }
  .options { display: grid; gap: 5px; max-height: 52dvh; overflow-y: auto; margin-top: 12px; }
  .options button { padding: 12px; border: 1px solid var(--line); }
  @container journal (max-width: 460px) {
    .meta input[type="date"] { order: 2; width: 100%; text-align: left; }
  }
</style>
