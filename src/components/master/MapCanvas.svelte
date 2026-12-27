<script>
  import { tick } from 'svelte'
  import { t } from '../../i18n/index.js'
  import { cellAt, cellName, rows, validCell } from '../../lib/battleGrid.js'
  import { drawTerrain, pointerCell, strokeCells } from '../../lib/mapEditor.js'
  import MapArt from '../ui/MapArt.svelte'
  import RuleIcon from '../ui/RuleIcon.svelte'

  export let grid
  export let panel
  export let brush
  export let shape
  export let commit
  export let undo
  export let redo
  export let canUndo
  export let canRedo

  let scroll
  let width = 0, height = 0
  let zoom = 1
  let pan = false
  let lines = true
  let cursor = null
  let stroke
  let preview
  $: size = Math.max(1, Math.min((width - 32) / grid.size, (height - 32) / rows(grid))) * zoom
  $: if (!validCell(grid, cursor)) cursor = null
  $: if (stroke && (stroke.base !== grid || stroke.panel !== panel)) cancel()
  $: aligning = panel === 'image' && !!grid.background
  $: resetPan(panel, brush, shape)

  function resetPan() {
    pan = false
    cursor = null
  }

  async function magnify(next) {
    const x = (scroll.scrollLeft + width / 2) / scroll.scrollWidth
    const y = (scroll.scrollTop + height / 2) / scroll.scrollHeight
    zoom = Math.max(1, Math.min(8, next))
    if (zoom === 1) pan = false
    await tick()
    scroll.scrollLeft = scroll.scrollWidth * x - width / 2
    scroll.scrollTop = scroll.scrollHeight * y - height / 2
  }

  function cancel() {
    stroke = null
    preview = null
  }
  function locate(event) {
    return pointerCell(grid, event.currentTarget.getBoundingClientRect(), event.clientX, event.clientY)
  }
  function begin(event) {
    if (stroke || event.button !== 0 || !event.isPrimary) return
    const start = locate(event)
    if (start === null || (!pan && panel !== 'draw' && !aligning)) return
    event.currentTarget.setPointerCapture(event.pointerId)
    stroke = { base: grid, id: event.pointerId, start, panel, brush, shape, pan, aligning,
      left: event.clientX, top: event.clientY,
      x: event.clientX + scroll.scrollLeft, y: event.clientY + scroll.scrollTop }
    move(event)
  }
  function move(event) {
    if (stroke && event.pointerId !== stroke.id) return
    if (stroke?.pan) {
      scroll.scrollLeft = stroke.x - event.clientX
      scroll.scrollTop = stroke.y - event.clientY
      return
    }
    if (stroke?.aligning) {
      const bg = grid.background
      if (event.clientX === stroke.left && event.clientY === stroke.top) {
        preview = null
        return
      }
      const shift = (origin, delta) => Math.min(250, Math.max(-250, Math.round((origin + delta / size) * 100) / 100))
      const x = shift(bg.x, event.clientX - stroke.left)
      const y = shift(bg.y, event.clientY - stroke.top)
      preview = { ...grid, background: { ...bg, x, y } }
      return
    }
    cursor = pan || panel !== 'draw' ? null : locate(event)
    if (!stroke || cursor === null || stroke.last === cursor) return
    const pen = stroke.shape === 'pen'
    const cells = stroke.brush === 'spawn' ? [cursor] :
      strokeCells(grid, pen ? stroke.last ?? stroke.start : stroke.start, cursor, stroke.shape)
    preview = drawTerrain(pen && preview ? preview : grid, cells, stroke.brush)
    stroke.last = cursor
  }
  function end(event) {
    if (event.pointerId !== stroke?.id) return
    move(event)
    if (preview) commit(preview)
    cancel()
    if (event.pointerType === 'touch') cursor = null
  }
  function keyboard(event) {
    if (event.key === 'Escape') return cancel()
    if (stroke || panel !== 'draw' || pan) return
    const from = cursor ?? grid.actor
    const directions = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault()
      cursor = from
      commit(drawTerrain(grid, [from], brush))
    } else if (directions[event.key]) {
      event.preventDefault()
      const [x, y] = directions[event.key]
      cursor = cellAt(grid, from % grid.size + x, Math.floor(from / grid.size) + y) ?? from
      const left = (cursor % grid.size + .5) * size + 16
      const top = (Math.floor(cursor / grid.size) + .5) * size + 16
      if (left - size < scroll.scrollLeft || left + size > scroll.scrollLeft + width) scroll.scrollLeft = left - width / 2
      if (top - size < scroll.scrollTop || top + size > scroll.scrollTop + height) scroll.scrollTop = top - height / 2
    }
  }
</script>

<div class="studio">
  <div class="bar">
    <button disabled={!canUndo} on:click={undo} title={$t('master.undo')} aria-label={$t('master.undo')}><RuleIcon type="undo" size={18}/></button>
    <button disabled={!canRedo} on:click={redo} title={$t('master.redo')} aria-label={$t('master.redo')}><span class="reverse"><RuleIcon type="undo" size={18}/></span></button>
    <i></i>
    <button aria-pressed={lines} title={$t('master.lines')} aria-label={$t('master.lines')} on:click={() => lines = !lines}>
      <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
        <path d="M1 1H19V19H1ZM7 1V19M13 1V19M1 7H19M1 13H19"/>
      </svg>
    </button>
    <button disabled={zoom === 1} aria-pressed={pan} title={$t('master.pan')} aria-label={$t('master.pan')} on:click={() => pan = !pan}>
      <svg viewBox="0 0 20 20" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
        <path d="M1 10H19M10 1V19M5 6L1 10L5 14M15 6L19 10L15 14M6 5L10 1L14 5M6 15L10 19L14 15"/>
      </svg>
    </button>
    <i></i>
    <button disabled={zoom === 1} aria-label={$t('turn.map.less')} on:click={() => magnify(zoom / 1.5)}>−</button>
    <button class="fit" title={$t('master.fitView')} aria-label={$t('master.fitView')} on:click={() => magnify(1)}>{Math.round(zoom * 100)}%</button>
    <button disabled={zoom === 8} aria-label={$t('turn.map.more')} on:click={() => magnify(zoom * 1.5)}>+</button>
  </div>
  <div class="scroll" bind:this={scroll} bind:clientWidth={width} bind:clientHeight={height}>
    <div class="pad">
      <div class="paper" class:pan={pan || aligning} class:idle={!pan && !aligning && panel !== 'draw'}
        style:width={grid.size * size + 'px'} style:height={rows(grid) * size + 'px'}
        role="button" aria-label={aligning ? $t('master.alignHint') : $t('master.canvas')} tabindex={panel === 'draw' ? 0 : -1} on:keydown={keyboard}
        on:pointerdown={begin} on:pointermove={move} on:pointerup={end}
        on:pointercancel={cancel} on:lostpointercapture={cancel} on:pointerleave={() => cursor = null}>
        <MapArt grid={preview ?? grid} {lines} {cursor} />
      </div>
    </div>
  </div>
  <div class="info">
    <span>{grid.size} × {rows(grid)}</span>
    <span aria-live="polite">
      {#if pan}{$t('master.pan')}
      {:else if cursor !== null}{cellName(grid, cursor)} · {$t('turn.map.' + ((preview ?? grid).tiles[cursor] ?? 'floor'))}
      {/if}
    </span>
    <span><RuleIcon type="flag" size={14}/> {$t('master.spawn')} {cellName(grid, (preview ?? grid).actor)}</span>
  </div>
</div>

<style>
  .studio { min-width: 0; min-height: 0; display: flex; flex-direction: column; overflow: hidden;
    border-radius: var(--radius); border: 1px solid var(--border-strong); background: #282435; }
  .bar, .info { display: flex; gap: 5px; background: var(--surface); align-items: center; padding: 6px 12px; }
  .bar { justify-content: center; }
  button { background: transparent; padding: 0; border-radius: 6px; border: 1px solid transparent; min-width: 38px;
    display: grid; place-items: center; color: var(--text); font: 600 21px var(--font-body); cursor: pointer; min-height: 36px; }
  button:hover:enabled, button[aria-pressed=true] { border-color: var(--accent); background: var(--selected-bg); color: var(--accent); }
  button:disabled { opacity: .35; cursor: default; }
  .fit { font-size: 13px; min-width: 53px; }
  i { height: 22px; background: var(--border); width: 1px; margin: 0 6px; }
  .reverse { display: flex; transform: scaleX(-1); }
  .scroll { flex: 1 1 0; min-height: 0; overflow: auto; overscroll-behavior: contain;
    background: radial-gradient(circle, #ffffff1f 1px, transparent 1.5px) 0 0 / 16px 16px; }
  .pad { display: grid; place-items: center; width: max-content; min-width: 100%; min-height: 100%; padding: 16px; }
  .paper { cursor: crosshair; touch-action: none; user-select: none; box-shadow: 0 5px 18px #0007; }
  .paper:focus-visible { outline: 2px solid #e4c283; outline-offset: 3px; }
  .paper.pan { cursor: grab; }
  .paper.idle { cursor: default; touch-action: auto; }
  .paper.pan:active { cursor: grabbing; }
  .info { justify-content: space-between; font-size: 13px; color: var(--text-muted); min-height: 34px; }
  .info span { display: flex; align-items: center; gap: 4px; }
  @media (max-width: 520px) {
    .bar { gap: 2px; padding: 3px; justify-content: space-evenly; }
    i { margin: 0; }
    button { min-width: 34px; flex-grow: 1; }
    .info { font-size: 12px; padding-inline: 8px; }
  }
</style>
