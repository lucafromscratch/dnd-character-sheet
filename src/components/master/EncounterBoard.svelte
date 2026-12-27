<script>
  import { onMount, tick } from 'svelte'
  import { t } from '../../i18n/index.js'
  import { cellAt, cellName, pathCells, rows } from '../../lib/battleGrid.js'
  import { side } from '../../lib/creatures.js'
  import { occupants } from '../../lib/encounter.js'
  import { lifeOf } from '../../lib/tableLife.js'
  import MapArt from '../ui/MapArt.svelte'
  import RuleIcon from '../ui/RuleIcon.svelte'

  export let state
  export let selected
  export let choose
  export let paths
  export let destination
  export let remaining
  export let aim = null
  $: area = new Set(aim?.cells ?? state.lastPower?.cells ?? [])
  $: zones = new Set((state.zones ?? []).flatMap(z => z.cells))
  let viewport
  let width = 0, height = 0
  let zoom = 1
  let focus = state.grid.actor
  $: grid = state.grid
  $: occupied = occupants(state)
  $: objects = groupObjects(state.ground)
  function groupObjects(ground = []) {
    const result = new Map()
    for (const item of ground) {
      if (!result.has(item.cell)) result.set(item.cell, [])
      result.get(item.cell).push(item.name)
    }
    return result
  }
  $: size = Math.max(19, Math.min(64, (width - 20) / grid.size, (height - 20) / rows(grid))) * zoom
  $: steps = new Map(pathCells(paths.get(destination)).map((cell, i) => [cell, i]))
  $: reactor = state.interrupt && state.participants.find(p => p.id === state.interrupt.id)
  $: anchor = reactor?.cell ?? selected?.cell
  $: if (anchor != null) center(anchor)
  onMount(() => { center(anchor) })

  async function center(cell) {
    await tick()
    if (!viewport) return
    focus = cell ?? grid.actor
    viewport.scrollLeft = (focus % grid.size + .5) * size - width / 2 + 10
    viewport.scrollTop = (Math.floor(focus / grid.size) + .5) * size - height / 2 + 10
  }
  function scale(factor) {
    zoom = Math.min(3, Math.max(.75, zoom * factor))
    center(anchor)
  }
  function navigate(event, cell) {
    const delta = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
    if (!delta) return
    event.preventDefault()
    const to = cellAt(grid, cell % grid.size + delta[0], Math.floor(cell / grid.size) + delta[1])
    if (to == null) return
    focus = to
    viewport.querySelector('[data-cell="' + to + '"]').focus()
  }
</script>

<div class="board">
  <div class="tools">
    <strong>{grid.name || $t('turn.map.short')} · {grid.size} × {rows(grid)}</strong>
    <button class="btn" aria-label={$t('turn.map.less')} disabled={zoom <= .75} on:click={() => scale(1 / 1.4)}>−</button>
    <button class="btn" aria-label={$t('turn.map.center')} on:click={() => center(anchor)}><RuleIcon type="target" size={18}/></button>
    <button class="btn" aria-label={$t('turn.map.more')} disabled={zoom >= 3} on:click={() => scale(1.4)}>+</button>
  </div>
  <div class="viewport" bind:this={viewport} bind:clientWidth={width} bind:clientHeight={height}>
    <div class="pad">
      <div class="cells" style:--cell={size + 'px'} style:--cols={grid.size}>
        <div class="art"><MapArt {grid} spawn={!state.round && !occupied.has(grid.actor)}/></div>
        {#each Array(grid.size * rows(grid)) as _, cell}
          {@const p = occupied.get(cell)}
          {@const objectsHere = objects.get(cell)}
          {@const life = p?.hp === 0 && lifeOf(p)}
          {@const path = paths.get(cell)}
          {@const label = [cellName(grid, cell), p && p.name, life && $t('rescue.' + life),
            p && p === reactor && $t(state.interrupt.trigger === 'gift' ? 'trade.title' : 'turn.reaction'),
            objectsHere && $t('returning.ground') + ' ' + objectsHere.join(', '),
            grid.tiles[cell] && $t('turn.map.' + grid.tiles[cell])].filter(Boolean).join(' · ')}
          <button class="square" class:target={!aim && destination === cell} class:reachable={!aim && path?.cost > 0 && path.cost <= remaining}
            class:zone={zones.has(cell)} class:area={area.has(cell)} class:preview={!!aim}
            class:leaving={state.interrupt?.to === cell}
            aria-label={label} title={label} data-cell={cell} tabindex={focus === cell ? 0 : -1}
            on:keydown={e => navigate(e, cell)} on:click={() => { focus = cell; choose(cell, p) }}>
            {#if p?.cell === cell}
              <span class="piece {p.team}" class:current={!state.finished && state.activeId === p.id} class:responding={p === reactor}
                class:selected={selected?.id === p.id} class:down={p.out || p.hp === 0} style:--side={side(p)}>
                {p.number}
                {#if p.maxHp}<i style:width={100 * p.hp / p.maxHp + '%'}></i>{/if}
                {#if life}<em class={life}>{life === 'stable' ? '+' : life === 'dying' ? '!' : '×'}</em>
                {:else if p.effects?.length || p.focus}<em>✦</em>{/if}
              </span>
            {/if}
            {#if steps.get(cell)}<b>{steps.get(cell)}</b>{/if}
            {#if objectsHere}<span class="loot">◆{objectsHere.length > 1 ? objectsHere.length : ''}</span>{/if}
          </button>
        {/each}
      </div>
    </div>
  </div>
</div>

<style>
  .board { display: flex; flex-direction: column; min-width: 0; min-height: 0; flex: 1;
    border-radius: var(--radius); border: 1px solid var(--border-strong); overflow: hidden; background: var(--surface); }
  .tools { display: flex; align-items: center; gap: 5px; padding: 6px 10px; }
  strong { margin-right: auto; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .btn { padding: 4px; min-width: 40px; font-size: 18px; }
  .viewport { flex: 1 1 0; min-height: 0; overflow: auto; background: radial-gradient(circle, #ffffff1f 1px, transparent 1.5px) 0 0 / 16px 16px, #282435; }
  .pad { display: grid; place-items: center; width: max-content; min-width: 100%; min-height: 100%; padding: 10px; }
  .cells { display: grid; grid-template-columns: repeat(var(--cols), var(--cell)); position: relative; }
  .art { position: absolute; inset: 0; }
  .cells .square { width: var(--cell); height: var(--cell); min-height: 0 !important; color: white; font: bold 14px var(--font-body);
    cursor: pointer; border: 0; padding: 0; position: relative; background: transparent; display: grid; place-items: center; }
  .square.reachable { background: #229a533d; }
  .square.zone { background: repeating-linear-gradient(45deg, #8235e367 0 4px, #8235e32b 4px 8px); }
  .square.area { background: #eabe4566; box-shadow: inset 0 0 0 1px #eabe45; }
  .square.preview { cursor: crosshair; }
  .square.area.preview { background: #fd8a407f; box-shadow: inset 0 0 0 2px #ffd176; }
  .square.area .piece { outline: 2px solid #ffc254; }
  .piece em { position: absolute; right: -4px; top: -5px; background: #4a2188; color: #ffe083;
    border-radius: 50%; padding: 1px 3px; font: bold 12px sans-serif; }
  .piece.down em { background: #292431; color: white; font-size: 15px; min-width: 17px; }
  .piece em.stable { background: #136346; }
  .loot { position: absolute; bottom: 0; left: 0; z-index: 4; color: #ffe189; background: #512e13;
    border: 1px solid #ffc969; border-radius: 4px; padding: 0 2px; font-size: clamp(9px, var(--cell) * .28, 16px); }
  .piece em.dying { background: #ae2135; }
  .square.target, .square:focus-visible { outline: 3px solid #6842ff; outline-offset: -2px; z-index: 4; }
  @media (hover: hover) { .square:hover { box-shadow: inset 0 0 0 2px #6449e4; } }
  .piece { background: #3853a0; border-radius: 50%; display: grid; place-items: center; border: 1px solid #fffc;
    position: absolute; left: 5%; top: 5%; width: calc(100% * var(--side) - 10%); height: calc(100% * var(--side) - 10%);
    font-size: clamp(10px, var(--cell) * .43, 26px); box-shadow: 0 1px 5px #0006; z-index: 1; pointer-events: none; }
  .monster { background: #9c333d; border-radius: 26%; }
  .ally { background: #176951; }
  .down { opacity: .7; filter: grayscale(1); text-decoration: line-through; }
  .piece.selected { outline: 2px solid white; box-shadow: 0 0 0 4px #452eb2; z-index: 2; }
  .piece.current { border: 3px solid #ffd261; box-shadow: 0 0 0 2px #4e3207, 0 0 8px #f4ba4e; }
  .square .piece.responding { outline: 3px solid #72fbe6; box-shadow: 0 0 0 5px #0f595b; z-index: 3; }
  .square.leaving { background: #61ddcf4d; outline: 2px dashed #72fbe6; outline-offset: -2px; }
  .piece i { position: absolute; height: 3px; bottom: -1px; border-radius: 5px; background: #6bed86; max-width: 90%; }
  b { color: white; background: #3255a0; border-radius: 50%; min-width: 1.5em; line-height: 1.5; pointer-events: none;
    z-index: 3; font-size: clamp(10px, var(--cell) * .38, 17px); }
</style>
