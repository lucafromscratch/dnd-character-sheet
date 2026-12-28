<script>
  import Modal from '../ui/Modal.svelte'
  import { t } from '../../i18n/index.js'
  import Icon from './JournalIcon.svelte'

  export let index
  export let initial
  export let go
  export let close
  let centerKey = initial.key
  let page = 0
  let trail = []
  let width = 0
  $: center = index.nodes.get(centerKey)
  $: neighbors = [...center.neighbors.keys()].map(k => index.nodes.get(k))
  $: compact = width < 550
  $: size = compact ? 4 : 6
  $: current = Math.min(page, Math.max(0, Math.ceil(neighbors.length / size) - 1))
  $: visible = neighbors.slice(current * size, (current + 1) * size)
  $: positions = arrange(visible.length, compact)

  function arrange(n, compact) {
    if (n === 1) return [[50, 15]]
    if (n === 2) return [[50, 15], [50, 85]]
    if (n === 3) return [[50, 15], [23, 85], [77, 85]]
    if (compact || n === 4) return [[25, 15], [75, 15], [25, 85], [75, 85]]
    return [[32, 15], [68, 15], [16, 50], [84, 50], ...(n === 5 ? [[50, 85]] : [[32, 85], [68, 85]])]
  }
  function focus(key) {
    trail = [...trail, centerKey]
    centerKey = key
    page = 0
  }
</script>

<Modal title={$t('notes.mapTitle')} wide on:close={close}>
  <div class="controls">
    <select aria-label={$t('notes.center')} value={centerKey} on:change={e => focus(e.target.value)}>
      {#each ['entries', 'npcs', 'places'] as kind}
        {#if index[kind].length}
          <optgroup label={$t('notes.' + kind)}>
            {#each index[kind] as n}
              <option value={n.key}>{n.label}{n.meta ? ' · ' + n.meta : ''}</option>
            {/each}
          </optgroup>
        {/if}
      {/each}
    </select>
    {#if trail.length}
      <button class="btn" aria-label={$t('notes.back')} on:click={() => { centerKey = trail.at(-1); trail = trail.slice(0, -1); page = 0 }}>
        <Icon name="back" />{$t('notes.back')}
      </button>
    {/if}
  </div>
  <div class="graph" bind:clientWidth={width} class:compact>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {#each positions as [x,y], i}
        <line x1="50" y1="50" x2={x} y2={y} data-kind={visible[i].kind} vector-effect="non-scaling-stroke" />
      {/each}
    </svg>
    {#each [center, ...visible] as n, i (n.key)}
      {@const [x, y] = i ? positions[i - 1] : [50, 50]}
      <button class="node" class:central={!i} data-kind={n.kind} title={n.label}
        style:left={x + '%'} style:top={y + '%'} on:click={() => i ? focus(n.key) : go(n)}>
        <span><Icon name={n.kind} size={15} />{i ? $t('notes.' + n.kind) : $t('notes.open')}</span>
        <strong>{n.label}</strong>
      </button>
    {/each}
  </div>
  <div class="controls">
    <p>{neighbors.length ? $t('notes.explore') : $t('notes.noEdges')}</p>
    {#if neighbors.length > size}
      <button class="btn" aria-label={$t('notes.previous')} disabled={!current} on:click={() => page = current - 1}><Icon name="prev" /></button>
      {current + 1}/{Math.ceil(neighbors.length / size)}
      <button class="btn" aria-label={$t('notes.next')} disabled={(current + 1) * size >= neighbors.length} on:click={() => page = current + 1}><Icon name="next" /></button>
    {/if}
  </div>
</Modal>

<style>
  .controls { display: flex; align-items: center; gap: 8px; font-size: 13px; }
  p, select { flex: 1; min-width: 0; }
  p { color: var(--text-muted); }
  .graph {
    position: relative; height: clamp(330px, 52dvh, 480px); border-radius: var(--radius);
    background: radial-gradient(circle, var(--border) .8px, transparent 1px) center / 18px 18px,
      color-mix(in srgb, var(--accent) 4%, var(--bg)); margin: 14px 0 4px;
  }
  svg { position: absolute; width: 100%; height: 100%; }
  line { stroke: var(--tone); stroke-width: 2; opacity: .65; }
  .node {
    position: absolute; transform: translate(-50%, -50%); width: min(28%, 195px);
    padding: 10px 6px; border-radius: var(--radius); border: 1px solid var(--tone); background: var(--surface);
    color: var(--text); box-shadow: var(--shadow); cursor: pointer; font: 15px/1.35 var(--font-title);
  }
  .compact .node { width: 46%; }
  .node span { font: 600 12px var(--font-body); display: flex; align-items: center; justify-content: center; gap: 6px; color: var(--tone); margin-bottom: 4px; }
  .node strong { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
  .node:is(:hover, :focus-visible) { outline: 2px solid var(--tone); outline-offset: 3px; }
  .node.central { background: color-mix(in srgb, var(--tone) 12%, var(--surface)); border-width: 2px; }
  .btn:disabled { opacity: .5; }
</style>
