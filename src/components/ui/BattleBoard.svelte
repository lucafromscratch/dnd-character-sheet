<script>
  import { onMount, tick } from 'svelte'
  import { t } from '../../i18n/index.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { formatDistance } from '../../lib/distance.js'
  import { cellAt, cellName, column, impassable, pathCells, rows } from '../../lib/battleGrid.js'
  import MapArt from './MapArt.svelte'
  import { classTheme } from '../../lib/classTheme.js'
  import CharacterAvatar from './CharacterAvatar.svelte'
  import RuleIcon from './RuleIcon.svelte'

  export let grid
  export let character
  export let paths
  export let markers
  export let remaining
  export let withDash
  export let selected
  export let line = null
  export let tool
  export let zoom
  export let choose
  let viewport
  let focus = grid.actor
  const axis = 24
  $: theme = classTheme(character.classes)
  $: size = grid.size
  $: height = rows(grid)
  $: illustrated = !!(grid.name || grid.background || Object.values(grid.tiles).some(t => !['wall', 'rough'].includes(t)))
  $: steps = new Map((tool === 'move' ? pathCells(paths.get(selected)) : []).map((cell, i) => [cell, i]))
  $: ray = new Set(line?.cells)

  export async function center(cell) {
    await tick()
    if (!viewport) return
    focus = cell ?? grid.actor
    viewport.scrollLeft = (focus % size + 0.5) * zoom - (viewport.clientWidth - axis) / 2
    viewport.scrollTop = (Math.floor(focus / size) + 0.5) * zoom - (viewport.clientHeight - axis) / 2
  }
  onMount(() => { center() })

  // The list of weapons changes the available height. Keep both ends of a
  // short shot visible and favor the target when the entire line won't fit.
  export async function frameTarget(cell) {
    await tick()
    if (!viewport) return
    const scroll = (a, b, extent) => {
      const span = extent - axis
      const middle = Math.abs(b - a) * zoom + zoom <= span ? (a + b) / 2 : b
      return (middle + 0.5) * zoom - span / 2
    }
    viewport.scrollLeft = scroll(grid.actor % size, cell % size, viewport.clientWidth)
    viewport.scrollTop = scroll(Math.floor(grid.actor / size), Math.floor(cell / size), viewport.clientHeight)
  }

  function navigate(event, cell) {
    const arrows = { ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowUp: [0, -1] }
    const delta = arrows[event.key]
    if (!delta) return
    event.preventDefault()
    const next = cellAt(grid, cell % size + delta[0], Math.floor(cell / size) + delta[1])
    if (next === null) return
    focus = next
    viewport.querySelector('[data-cell="' + next + '"]').focus()
  }

  function range(path, remaining, withDash) {
    if (!path) return 'blocked'
    if (path.cost <= remaining) return 'reachable'
    return path.cost <= withDash ? 'dash' : 'far'
  }
</script>

<div class="viewport" bind:this={viewport} style:--cell={zoom + 'px'} style:--axis={axis + 'px'}
  style:--count={size} style:--rows={height} role="group" aria-label={$t('turn.map.title')}>
  <div class="board" class:illustrated>
    {#if illustrated}
      <div class="art"><MapArt {grid} spawn={false} /></div>
    {/if}
    <span class="corner" aria-hidden="true">↑</span>
    {#each Array(size) as _, x}
      <span class="col" aria-hidden="true">{column(x)}</span>
    {/each}
    {#each Array(height) as _, y}
      <span class="row" aria-hidden="true">{y + 1}</span>
      {#each Array(size) as _, x}
        {@const cell = y * size + x}
        {@const actor = cell === grid.actor}
        {@const tile = grid.tiles[cell]}
        {@const path = paths.get(cell)}
        {@const state = tool === 'move' ? range(path, remaining, withDash) : ''}
        {@const weapons = markers.get(cell)}
        {@const step = steps.get(cell)}
        {@const label = [cellName(grid, cell), actor && (character.name || $t('turn.map.you')),
          tile && $t('turn.map.' + tile), weapons?.join(', '),
          !actor && !tile && !state && $t('turn.map.floor'),
          !actor && !impassable(tile) && state && $t('turn.map.' + state),
          state && path?.cost ? formatDistance(path.cost, $distanceUnit) : ''].filter(Boolean).join(' · ')}
        <button type="button" class="tile {state}" class:current={actor} class:wall={tile === 'wall'}
          class:ray={ray.has(cell)} class:blockedRay={line?.blocked && ray.has(cell)}
          class:rough={tile === 'rough'} class:route={!!step} class:target={selected === cell}
          aria-label={label} title={label} aria-pressed={selected === cell}
          tabindex={focus === cell ? 0 : -1} data-cell={cell}
          on:keydown={event => navigate(event, cell)} on:click={() => { focus = cell; choose(cell) }}>
          {#if actor}
            <span class="token" style:background={theme.night}>
              <CharacterAvatar {theme} portrait={character.portrait} />
            </span>
          {:else if tool === 'attack' && selected === cell}
            <span class="aim"><RuleIcon type="target" size={Math.min(26, zoom - 6)} /></span>
          {:else if step}
            <b>{step}</b>
          {:else if state === 'blocked' && !impassable(tile)}
            <span class="cross">×</span>
          {/if}
          {#if weapons}
            <span class="weapon" class:badge={actor || !!step || selected === cell}>
              <RuleIcon type="dagger" size={actor || step || selected === cell ? 13 : Math.min(20, zoom - 6)} />
              {#if weapons.length > 1}<sup>{weapons.length}</sup>{/if}
            </span>
          {/if}
        </button>
      {/each}
    {/each}
  </div>
</div>

<style>
  .viewport { flex: 1 1 0; min-height: 180px; overflow: auto; overscroll-behavior: contain;
    background: var(--surface-2); border: 1px solid var(--border-strong); border-radius: var(--radius);
    scroll-padding: calc(var(--axis) + 4px) 4px 4px calc(var(--axis) + 4px); }
  .board { display: grid; width: max-content; margin: auto; user-select: none; position: relative;
    grid-template-columns: var(--axis) repeat(var(--count), var(--cell));
    grid-template-rows: var(--axis) repeat(var(--rows), var(--cell)); }
  .art { position: absolute; inset: var(--axis) 0 0 var(--axis); }
  .col, .row, .corner { background: var(--surface-2); font: 650 11px/1 var(--font-body);
    color: var(--text-muted); position: sticky; z-index: 3; display: grid; place-items: center; }
  .col, .corner { top: 0; border-bottom: 1px solid var(--border-strong); }
  .row, .corner { left: 0; border-right: 1px solid var(--border-strong); }
  .corner { z-index: 4; font-size: 15px; }
  .board button.tile { min-height: 0 !important; height: var(--cell); width: var(--cell);
    display: grid; place-items: center; position: relative; cursor: pointer; padding: 0;
    background-color: var(--surface); color: var(--text); border: 0;
    box-shadow: inset -1px -1px color-mix(in srgb, var(--text) 19%, transparent); }
  .board .tile.reachable { background-color: color-mix(in srgb, var(--success) 20%, var(--surface)); }
  .board .tile.dash { background-color: color-mix(in srgb, var(--warning) 22%, var(--surface)); }
  .board .tile.far, .board .tile.blocked { background-color: color-mix(in srgb, var(--danger) 11%, var(--surface)); }
  .board .tile.rough { background-image: repeating-linear-gradient(130deg, transparent 0 5px,
    color-mix(in srgb, var(--text) 24%, transparent) 5px 7px); }
  .board .tile.wall { background: #37353f; border: 1px solid #211f26;
    box-shadow: inset 0 3px #64626a, inset 0 -3px #282631; }
  .board.illustrated .tile { background: transparent; box-shadow: none; border: none; }
  .board.illustrated .tile.reachable { background-color: #31985936; }
  .board.illustrated .tile.dash { background-color: #ffba3152; }
  .board.illustrated .tile.far, .board.illustrated .tile.blocked:not(.wall) { background-color: #a6212724; }
  .board .tile.route { background-color: color-mix(in srgb, #2885da 46%, var(--surface)); }
  .route b { background: #155791; border-radius: 50%; min-width: 1.55em; line-height: 1.55;
    font-size: clamp(10px, calc(var(--cell) / 3), 14px); color: white; }
  .board button.tile.target { box-shadow: inset 0 0 0 3px #2074bf; }
  .board .tile.ray:not(.wall) { background-color: color-mix(in srgb, #2885da 27%, var(--surface)); }
  .board .tile.blockedRay:not(.wall) { background-color: color-mix(in srgb, var(--danger) 23%, var(--surface)); }
  .aim { display: grid; background: #155791; color: white; border-radius: 50%; padding: 2px; }
  .blockedRay .aim { background: #9c2e21; }
  .board .tile.current { background-color: color-mix(in srgb, var(--accent) 23%, var(--surface)); }
  .tile:focus-visible { outline: 3px solid var(--accent); outline-offset: -3px; z-index: 2; }
  @media (hover: hover) {
    .tile:hover { outline: 2px solid var(--text); outline-offset: -2px; }
  }
  .token { width: 84%; aspect-ratio: 1; border-radius: 50%; box-shadow: 0 0 0 1px #ffdf97, 0 2px 4px #0005; }
  .cross { opacity: .5; font-size: 16px; }
  .weapon { border-radius: 50%; display: flex; padding: 2px; background: #ffdf97; color: #382605; }
  .badge { position: absolute; bottom: 1px; right: 1px; }
  sup { position: absolute; top: 0; right: 1px; background: var(--surface); color: var(--text); border-radius: 5px; padding: 0 2px; }
</style>
