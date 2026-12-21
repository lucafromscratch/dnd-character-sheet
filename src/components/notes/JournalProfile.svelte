<script>
  import { t, format } from '../../i18n/index.js'
  import Icon from './JournalIcon.svelte'

  export let node
  export let index
  export let go
  export let update
  export let remove
  export let materialize

  $: item = node.item
  $: npc = node.kind === 'npcs'
  $: neighbors = [...node.neighbors.keys()].map(k => index.nodes.get(k))
  $: history = neighbors.filter(n => n.kind === 'entries')
  $: sessionsOnly = history.every(n => n.item.type === 'session')
  $: historyTitle = !history.length ? 'history'
    : sessionsOnly ? (history.length === 1 ? 'oneSession' : 'manySessions')
    : (history.length === 1 ? 'oneAppearance' : 'manyAppearances')
  $: related = neighbors.filter(n => n.kind !== 'entries')
  $: ambiguous = item.name.trim() && [...index.npcs, ...index.places].some(n =>
    n.key !== node.key && n.item.name.trim().toLowerCase() === item.name.trim().toLowerCase())
</script>

<article class="card paper" data-kind={node.kind}>
  <div class="top">
    <strong><Icon name={node.kind} />{$t('notes.' + node.kind)}</strong>
    {#if !node.implicit}
      <button class="tool danger" aria-label={$t('common.delete')} title={$t('common.delete')} on:click={remove}><Icon name="trash" /></button>
    {/if}
  </div>
  {#if node.implicit}
    <h2>{item.name}</h2>
    <p>{$t('notes.implicit')}</p>
    <button class="btn" on:click={() => materialize(item.name)}>{$t('notes.profile')}</button>
  {:else}
    <input class="heading" aria-label={$t(npc ? 'notes.npcName' : 'notes.placeName')}
      placeholder={$t(npc ? 'notes.npcName' : 'notes.placeName')} value={item.name} on:input={e => update(node, { name: e.target.value })} />
    {#if ambiguous}<p role="status">{$t('notes.sameName')}</p>{/if}
    <div class="fields">
      {#if npc}
        <label>{$t('notes.npcRole')}<input value={item.role} on:input={e => update(node, { role: e.target.value })} /></label>
        <label>{$t('notes.npcLocation')}<input list="known-places" value={item.location} on:input={e => update(node, { location: e.target.value })} /></label>
        <datalist id="known-places">
          {#each index.places.filter(p => !p.implicit) as place}<option value={place.label}></option>{/each}
        </datalist>
      {:else}
        <label>{$t('notes.placeDescription')}<input value={item.description} on:input={e => update(node, { description: e.target.value })} /></label>
      {/if}
    </div>
  {/if}
  <section>
    <h3>{format($t('notes.' + historyTitle), { count: history.length })}</h3>
    {#each history as n (n.key)}
      <button class="appearance" on:click={() => go(n, true, node.key)}>
        <small>{n.meta}</small>
        <b>{n.label}</b>
        <span>{node.neighbors.get(n.key)}</span>
        <Icon name="next" />
      </button>
    {:else}
      <p>{$t('notes.noHistory')}</p>
    {/each}
  </section>
  {#if related.length}
    <div class="related">
      {#each related as n (n.key)}
        <button data-kind={n.kind} on:click={() => go(n)}><Icon name={n.kind} size={16} />{n.label}</button>
      {/each}
    </div>
  {/if}
  {#if !node.implicit}
    <label>{$t(npc ? 'notes.npcNotes' : 'notes.placeNotes')}
      <textarea rows="5" value={item.notes} on:input={e => update(node, { notes: e.target.value })}></textarea>
    </label>
  {/if}
</article>

<style>
  .top, strong, h3, .related, .related button { display: flex; align-items: center; gap: 8px; }
  .top { justify-content: space-between; }
  strong { font-size: 14px; color: var(--tone); }
  h2, h3 { font-family: var(--font-title); margin: 0; }
  .fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr)); gap: 10px; }
  label { display: grid; gap: 6px; min-width: 0; color: var(--text-muted); font: 500 13px var(--font-body); }
  label input, textarea { min-width: 0; width: 100%; background: color-mix(in srgb, var(--surface-2) 45%, var(--surface)); font-size: 15px; }
  textarea { resize: vertical; }
  section { margin: 20px 0; border-top: 1px solid var(--line); padding-top: 15px; }
  p { color: var(--text-muted); margin: 10px 0; font-size: 14px; }
  .appearance {
    color: var(--text); background: transparent; padding: 12px 6px; margin-top: 4px; display: grid;
    grid-template-columns: 1fr auto; text-align: left; width: 100%; border: 0; border-bottom: 1px solid var(--line);
    font: 14px/1.5 var(--font-body); gap: 3px 8px; cursor: pointer; overflow-wrap: anywhere;
  }
  .appearance span, small, b { grid-column: 1; }
  .appearance span { color: var(--text-muted); }
  .appearance small { font-size: 12px; color: var(--ink); font-weight: 600; }
  .appearance :global(svg) { grid-column: 2; grid-row: 1/4; align-self: center; color: var(--text-muted); }
  .related { flex-wrap: wrap; margin-bottom: 16px; }
  .related button { background: transparent; border: 1px solid var(--line); border-radius: var(--radius); padding: 9px; color: var(--tone); cursor: pointer; overflow-wrap: anywhere; }
  .appearance:hover, .related button:hover { background: var(--selected-bg); }
</style>
