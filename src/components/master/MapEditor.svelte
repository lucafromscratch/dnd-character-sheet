<script>
  import { t } from '../../i18n/index.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { formatDistance } from '../../lib/distance.js'
  import { dialogState, showNotice } from '../../stores/dialog.js'
  import Modal from '../ui/Modal.svelte'
  import { difficult, impassable, minSize, maxSize, rows, square, terrain, validSize } from '../../lib/battleGrid.js'
  import { resizeMap } from '../../lib/mapEditor.js'
  import { fitBackground } from '../../lib/mapImage.js'
  import { MapConflict, saveMap } from '../../lib/mapLibrary.js'
  import { draftWriter } from '../../lib/editorDrafts.js'
  import RuleIcon from '../ui/RuleIcon.svelte'
  import MapArt from '../ui/MapArt.svelte'
  import MapCanvas from './MapCanvas.svelte'
  import ImportImage from './ImportImage.svelte'

  export let grid
  export let original
  export let restored
  export let name
  export let close

  let savedGrid = original?.grid
  let savedName = original?.grid?.name
  let status = restored ? 'saved' : ''
  const writer = draftWriter('map', restored, value => status = value)
  let initial = true
  function remember(dirty, grid, name, original) {
    if (!initial || !restored) {
      const source = original && { id: original.id, revision: original.revision }
      writer.update(dirty ? { grid, name, original: source } : null)
    }
    initial = false
  }
  let busy = false
  let leaving = false
  let conflict = false
  let past = [], future = []
  let panel = 'draw'
  let brush = 'wall'
  let shape = 'pen'
  let width, height
  const materials = [...terrain, 'floor', 'spawn']
  $: dirty = grid !== savedGrid || name !== savedName
  $: remember(dirty, grid, name, original)
  $: bg = grid.background
  $: columns = grid.size
  $: rowCount = rows(grid)
  $: width = columns
  $: height = rowCount
  $: baseWidth = bg && Math.min(columns, rowCount * bg.width / bg.height)
  $: hint = brush === 'floor' || brush === 'spawn' ? brush :
    impassable(brush) ? 'blocked' : difficult(brush) ? 'slow' : brush === 'hazard' ? 'hazard' : 'normal'

  function commit(next) {
    if (!next || next === grid || busy) return
    past = [...past.slice(-39), grid]
    grid = next
    future = []
  }
  function undo() {
    if (!past.length || busy) return
    future = [...future, grid]
    grid = past.at(-1)
    past = past.slice(0, -1)
  }
  function redo() {
    if (!future.length || busy) return
    past = [...past, grid]
    grid = future.at(-1)
    future = future.slice(0, -1)
  }
  async function save() {
    if (!name.trim() || busy || !dirty) return
    busy = true
    try {
      const result = await saveMap({ ...grid, name }, conflict ? null : original)
      try { await writer.discard() } catch { await showNotice($t('drafts.removeFailed')) }
      original = result
      name = savedName = original.grid.name
      savedGrid = grid
      conflict = false
    } catch (error) {
      conflict = error instanceof MapConflict
      await showNotice(conflict ? $t('master.conflict') : $t('master.failed'))
    } finally { busy = false }
  }
  async function leave(keep) {
    leaving = false
    busy = true
    try {
      if (!keep) await writer.discard()
      else if (!await writer.flush()) return
      close()
    } catch { await showNotice($t('drafts.removeFailed')) }
    finally { busy = false }
  }
  function shortcut(event) {
    if ($dialogState || busy || leaving || !(event.ctrlKey || event.metaKey)) return
    if (event.key.toLowerCase() === 's') {
      event.preventDefault()
      save()
    } else if (event.key.toLowerCase() === 'z' && !event.target.matches('input, select, textarea')) {
      event.preventDefault()
      if (event.shiftKey) redo()
      else undo()
    }
  }
  function resize() {
    const next = resizeMap(grid, width, height)
    if (!next) return showNotice($t('master.noSpace'))
    commit(next)
  }
  function setImage(image, stretch = false) {
    commit({ ...grid, background: fitBackground(image, columns, rowCount, stretch) })
  }
  function removeImage() {
    const next = { ...grid }
    delete next.background
    commit(next)
  }
  function adjust(key, input) {
    if (!input.validity.valid || !Number.isFinite(input.valueAsNumber)) {
      input.value = Number(bg[key].toFixed(2))
      return
    }
    commit({ ...grid, background: { ...bg, [key]: input.valueAsNumber } })
  }
  function scaleImage(value) {
    const width = baseWidth * value / 100
    const height = width * bg.height / bg.width
    commit({ ...grid, background: { ...bg, width, height,
      x: bg.x + (bg.width - width) / 2, y: bg.y + (bg.height - height) / 2 } })
  }
</script>

<svelte:window on:pagehide={writer.suspend} on:beforeunload={writer.suspend} on:keydown={shortcut} />
<svelte:document on:visibilitychange={() => document.hidden && writer.suspend()} />
<div class="editor">
  <header>
    <button class="btn" disabled={busy} on:click={() => dirty ? leaving = true : leave(false)}>← {$t('master.back')}</button>
    <input class="name" disabled={busy} aria-label={$t('master.name')} placeholder={$t('master.name')} maxlength="80" bind:value={name} />
    <small role="status">{busy ? $t('master.pending') : dirty ? $t(status ? 'drafts.' + status : 'master.unsaved') : $t('master.saved')}</small>
    <button class="btn btn-accent" disabled={busy || !name.trim() || !dirty} on:click={save}>
      {conflict ? $t('master.saveCopy') : $t('master.save')}
    </button>
  </header>

  <div class="workspace">
    <MapCanvas {grid} {panel} {brush} {shape} {commit} {undo} {redo} canUndo={!!past.length} canRedo={!!future.length} />
    <aside>
      <nav aria-label={$t('master.tools')}>
        {#each ['draw', 'image', 'grid'] as key}
          <button aria-pressed={key === panel} on:click={() => panel = key}>{$t('master.' + key)}</button>
        {/each}
      </nav>
      {#if panel === 'draw'}
        <label class="shapes">
          {$t('master.tool')}
          <select bind:value={shape} disabled={brush === 'spawn'}>
            {#each ['pen', 'line', 'rectangle', 'fill'] as key}
              <option value={key}>{$t('master.' + key)}</option>
            {/each}
          </select>
        </label>
        <div class="palette">
          {#each materials as tile}
            <button aria-pressed={brush === tile} on:click={() => brush = tile}>
              <span class="swatch">
                <MapArt grid={{ size: 1, actor: 0, tiles: { 0: tile } }} lines={false} spawn={tile === 'spawn'} />
              </span>
              {tile === 'floor' ? $t('master.eraser') : tile === 'spawn' ? $t('master.spawn') : $t('turn.map.' + tile)}
            </button>
          {/each}
        </div>
        <p>{$t('master.hints.' + hint)}</p>
      {:else if panel === 'image'}
        <div class="row">
          <ImportImage choose={image => setImage(image)} replace={!!bg} bind:busy />
          {#if bg}<button class="btn btn-danger" on:click={removeImage}>{$t('common.remove')}</button>{/if}
        </div>
        {#if bg}
          <div class="row">
            <button class="btn" on:click={() => setImage(bg)}>{$t('master.fit')}</button>
            <button class="btn" on:click={() => setImage(bg, true)}>{$t('master.stretch')}</button>
          </div>
          <label>
            {$t('master.opacity')} · {Math.round(bg.opacity * 100)}%
            <input type="range" min="0" max="1" step=".01" value={bg.opacity} on:change={e => adjust('opacity', e.currentTarget)} />
          </label>
          <label>
            {$t('master.scale')} · {Math.round(bg.width / baseWidth * 100)}%
            <input type="range" min="10" max="400"
              value={Math.round(bg.width / baseWidth * 100)} on:change={e => scaleImage(e.currentTarget.valueAsNumber)} />
          </label>
          <div class="row">
            {#each ['x', 'y'] as coord}
              <label>
                {$t('master.offset')} {coord.toUpperCase()}
                <input type="number" step="0.01" min="-250" max="250" value={Number(bg[coord].toFixed(2))}
                  on:change={e => adjust(coord, e.currentTarget)} />
              </label>
            {/each}
          </div>
          <p>{$t('master.alignHint')}</p>
        {:else}
          <p>{$t('master.imageHint')}</p>
        {/if}
      {:else}
        <div class="row">
          <label>{$t('master.columns')}<input type="number" min={minSize} max={maxSize} bind:value={width} /></label>
          <label>{$t('master.rows')}<input type="number" min={minSize} max={maxSize} bind:value={height} /></label>
        </div>
        <p>{minSize}–{maxSize} · 1 {$t('master.cell')} = {formatDistance(square, $distanceUnit)}</p>
        <button class="btn" disabled={!validSize(width) || !validSize(height) || width === columns && height === rowCount}
          on:click={resize}>{$t('master.apply')}</button>
        <p>{$t('master.resizeHint')}</p>
        <button class="btn btn-danger" disabled={!Object.keys(grid.tiles).length}
          on:click={() => commit({ ...grid, tiles: {} })}>{$t('master.clear')}</button>
      {/if}
    </aside>
  </div>
</div>

{#if leaving}
  <Modal title={$t('common.confirm')} on:close={() => leaving = false}>
    <p>{$t('master.discard')}</p>
    <div class="exit-actions">
      <button class="btn" on:click={() => leaving = false}>{$t('common.cancel')}</button>
      <button class="btn btn-danger" on:click={() => leave(false)}>{$t('drafts.remove')}</button>
      <button class="btn btn-accent" on:click={() => leave(true)}>{$t('drafts.keep')}</button>
    </div>
  </Modal>
{/if}

<style>
  .exit-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
  .editor { display: flex; flex-direction: column; height: 100dvh; min-height: 490px; gap: 14px;
    padding: max(14px, env(safe-area-inset-top)) 16px max(16px, env(safe-area-inset-bottom)); }
  header, nav, .row, .shapes, .palette button { display: flex; align-items: center; gap: 8px; }
  .editor .btn, .row :global(.btn) { letter-spacing: normal; font-size: 14px; padding: 8px 10px; }
  button:disabled { opacity: .55; cursor: default; }
  .name { flex: 1; background: var(--surface); height: 42px; padding: 6px 12px;
    font: bold 20px Georgia, serif; }
  small { font-size: 13px; color: var(--text-muted); margin-inline: 8px; }
  .workspace { flex: 1; display: grid; grid-template-columns: 276px 1fr; grid-template-rows: minmax(0, 1fr); min-height: 0; gap: 14px; }
  aside { grid-area: 1 / 1; display: flex; flex-direction: column; gap: 14px; min-width: 0; overflow-y: auto;
    background: var(--surface); padding: 12px; border: 1px solid var(--border); border-radius: var(--radius); }
  nav { border-bottom: 1px solid var(--border); gap: 4px; padding-bottom: 10px; }
  nav button, .palette button { border: 1px solid var(--border); background: var(--surface-2); color: var(--text); cursor: pointer;
    min-height: 40px; border-radius: var(--radius-sm); padding: 6px; font: 600 13px var(--font-body); }
  nav button { flex: 1; background: transparent; border-color: transparent; font-size: 14px; }
  button[aria-pressed]:hover { border-color: var(--accent); }
  button[aria-pressed=true] { border-color: var(--accent); color: var(--accent); background: var(--selected-bg); }
  .palette { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px; }
  .palette button { text-align: left; min-height: 50px; }
  .swatch { display: block; width: 28px; height: 28px; flex-shrink: 0; overflow: hidden; border-radius: 5px; box-shadow: 0 0 0 1px #0002; }
  label { display: grid; gap: 6px; color: var(--text-muted); font: 600 14px var(--font-body); }
  .row > :global(*) { flex: 1; min-width: 0; }
  .row :global(.btn) { flex: auto; }
  input, select { width: 100%; min-width: 0; font-size: 15px; min-height: 38px; }
  input[type=range] { margin: 0; padding: 0; min-height: 24px; cursor: pointer; }
  p { color: var(--text-muted); margin: 0; line-height: 1.5; font-size: 14px; }
  @media (max-width: 740px) {
    .editor { height: auto; min-height: 100dvh; gap: 6px; padding: max(7px, env(safe-area-inset-top)) 7px max(12px, env(safe-area-inset-bottom)); }
    header { flex-wrap: wrap; gap: 6px; }
    .name { order: -1; flex-basis: 100%; }
    small { margin: 0 auto; font-size: 12px; }
    .editor .btn { padding-inline: 8px; font-size: 13px; }
    .workspace { grid-template-columns: 1fr; grid-template-rows: clamp(310px, 100dvh - 482px, 70dvh) auto; gap: 6px; }
    aside { grid-area: auto; gap: 7px; padding: 7px; }
    nav { padding-bottom: 5px; }
    .palette { grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 4px; }
    .palette button { font-size: 11px; flex-direction: column; text-align: center; gap: 4px; padding: 6px 1px; }
    .swatch { width: 22px; height: 22px; }
    p { font-size: 13px; }
  }
</style>
