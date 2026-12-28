<script>
  import { t, format } from '../../i18n/index.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { formatDistance } from '../../lib/distance.js'
  import { cellName, gridPaths, impassable, markerCell, maxSize, newGrid, rows, square } from '../../lib/battleGrid.js'
  import MapPicker from './MapPicker.svelte'
  import { askConfirm } from '../../stores/dialog.js'
  import { targetLine } from '../../lib/gridAttacks.js'
  import { combatOptions } from '../../lib/combatOptions.js'
  import CombatHands from '../tabs/CombatHands.svelte'
  import CombatGround from '../tabs/CombatGround.svelte'
  import MapAttacks from './MapAttacks.svelte'
  import CombatPrompt from './CombatPrompt.svelte'
  import BattleBoard from '../ui/BattleBoard.svelte'
  import Modal from '../ui/Modal.svelte'
  import RuleIcon from '../ui/RuleIcon.svelte'

  export let character
  export let view
  export let session
  export let close

  const blank = newGrid()
  const sizes = [26, 34, 44, 56, 68]
  let scale = 2
  let board
  let tool = 'move'
  let selected = null
  let message = ''
  let prompt
  let weaponsOpen = false
  let picking = false
  let relocating
  $: turn = character.combat
  $: grid = turn.grid ?? blank
  $: move = view.move
  $: paths = gridPaths(grid, move)
  $: markers = markWeapons(grid, view.ground)
  $: remaining = turn.waiting ? 0 : move.remaining
  $: dashes = view.options.filter(o => !o.reason && ['dash', 'quickDash'].includes(o.id))
  $: withDash = dashes.length ? Math.max(remaining, move.total + move.speed - turn.spent) : remaining
  $: route = paths.get(selected)
  $: canMove = route && route.cost > 0 && route.cost <= remaining
  $: canDash = route && route.cost > remaining && route.cost <= withDash
  $: attacking = tool === 'attack'
  $: editing = !['move', 'attack', 'locate'].includes(tool)
  $: line = attacking ? targetLine(grid, selected) : null
  $: canUndo = $session.undoMap
  $: map = { from: grid.actor, size: grid.size, height: rows(grid), cell: selected }
  $: onBoard = turn.grid ? view : combatOptions({ ...character, combat: { ...turn, grid } })
  $: groundHere = selected == null ? onBoard.ground : onBoard.ground.filter(o => markerCell(grid, o.source.position) === selected)
  $: weaponView = { ...onBoard, ground: groundHere,
    options: onBoard.options.filter(o => !o.pickup || groundHere.includes(o.pickup.location)) }
  $: last = turn.log.at(-1)

  function markWeapons(grid, ground) {
    const markers = new Map()
    for (const { source, name } of ground) {
      const cell = markerCell(grid, source.position)
      if (cell === null) continue
      if (!markers.has(cell)) markers.set(cell, [])
      markers.get(cell).push(name)
    }
    return markers
  }

  function mode(next) {
    tool = next
    selected = null
    message = ''
    relocating = null
  }
  function switchTool(next) {
    const cell = selected
    mode(next)
    if (cell != null && cell !== grid.actor) choose(cell)
  }
  function choose(cell) {
    message = ''
    if (relocating) {
      if (impassable(grid.tiles[cell])) {
        message = 'blocked'
        return
      }
      if (session.apply('locate', { groundId: relocating.source.groundId, map: { ...map, cell } })) mode('move')
    } else if (!editing) {
      selected = cell
      if (attacking) board.frameTarget(cell)
    } else if (tool === 'place') {
      if (session.apply('place', { cell })) mode('move')
    } else if (impassable(tool) && (cell === grid.actor || markers.has(cell))) {
      message = 'occupied'
    } else {
      session.apply('paint', { cell, tile: tool })
    }
  }
  function confirm(dash) {
    if (dash ? !canDash : !canMove) return
    if (!session.apply('gridMove', { from: grid.actor, cell: selected, dash })) {
      message = 'blocked'
      return
    }
    mode('move')
    board.center()
  }
  function undo() {
    if (!canUndo || !session.undo()) return
    mode(attacking ? 'attack' : editing && tool !== 'place' ? tool : 'move')
    weaponsOpen = false
    board.center()
  }
  function relocate(item) {
    weaponsOpen = false
    mode('locate')
    relocating = item
  }
  function apply(id, input = {}) {
    const context = prompt?.map ?? map
    prompt = null
    if (!session.apply(id, { ...input, map: context })) {
      message = 'changed'
      weaponsOpen = false
      return
    }
    if (id === 'approach' || id.startsWith('pickup/')) {
      weaponsOpen = false
      mode('move')
      board.center()
    }
  }
  function select(option, weapon = '', side, aim = null) {
    if (option.reason) return
    if (option.weapons || option.die || option.mastery || (option.operation && option.cost === 'action')) {
      prompt = { option, weapon, side, aim, map }
    } else apply(option.id, { hand: side, groundId: option.pickup?.location.source.groundId })
  }
  function expand() {
    if (session.apply('expandGrid')) {
      mode(tool === 'place' ? 'wall' : tool)
      board.center()
    }
  }
  async function loadMap(grid) {
    picking = false
    const original = character
    if (turn.grid && !await askConfirm($t('master.replace'), { confirmLabel: $t('master.load') })) return
    if (original !== character) {
      message = 'changed'
      return
    }
    if (!session.apply('loadGrid', { grid })) {
      message = 'occupied'
      return
    }
    mode('move')
    board.center()
  }
  function resize(delta) {
    scale += delta
    board.center(selected)
  }
</script>

<Modal wide catalog title={grid.name || $t('turn.map.title')} on:close={close}>
  <div class="map">
    <div class="toolbar">
      <div class="modes">
        <button class="btn" aria-pressed={tool === 'move'} on:click={() => switchTool('move')}>{$t('turn.map.move')}</button>
        <button class="btn" aria-pressed={attacking} on:click={() => switchTool('attack')}>{$t('turn.map.attack')}</button>
        <button class="btn" aria-pressed={editing} disabled={turn.waiting} on:click={() => mode('wall')}>{$t('turn.map.edit')}</button>
      </div>
      <div class="zoom">
        <button class="btn" aria-label={$t('turn.map.less')} disabled={!scale} on:click={() => resize(-1)}>−</button>
        <button class="btn" aria-label={$t('turn.map.center')} title={$t('turn.map.center')}
          on:click={() => board.center()}><RuleIcon type="target" size={20} /></button>
        <button class="btn" aria-label={$t('turn.map.more')} disabled={scale === sizes.length - 1} on:click={() => resize(1)}>+</button>
      </div>
    </div>
    <div class="status">
      <strong>{character.name || $t('turn.map.you')} · {cellName(grid, grid.actor)}</strong>
      <span>{$t('turn.moveShort')} <b>{formatDistance(remaining, $distanceUnit)} / {formatDistance(move.total, $distanceUnit)}</b></span>
    </div>
    {#if editing}
      <div class="brushes">
        {#each ['wall', 'rough', 'floor', ...(!turn.grid ? ['place'] : []), ...(grid.name ? ['door', 'openDoor'] : [])] as brush}
          <button class="btn" aria-pressed={tool === brush} on:click={() => mode(brush)}>
            {#if brush === 'wall' || brush === 'rough'}<i class={brush}></i>{/if}
            {$t('turn.map.' + brush)}
          </button>
        {/each}
        <button class="btn" aria-haspopup="dialog" on:click={() => picking = true}>{$t('master.load')}</button>
      </div>
    {:else if attacking}
      <div class="key">
        {#if last && typeof last.hit === 'boolean' && turn.strike?.targetCell != null}
          <strong>{cellName(grid, turn.strike.targetCell)} · {last.name || $t('turn.unarmed')} · {$t(last.hit ? 'turn.hit' : 'turn.miss')}</strong>
        {/if}
        {$t('turn.map.aimHint')}
      </div>
    {:else if relocating}
      <div class="key">{format($t('turn.map.placeWeapon'), { name: relocating.name })}</div>
    {:else}
      <div class="key">
        {#each ['reachable', ...(withDash > remaining ? ['dash'] : []), 'far', 'wall', 'rough'] as label}
          <span><i class={label}></i>{$t('turn.map.' + label)}</span>
        {/each}
      </div>
    {/if}
    <BattleBoard bind:this={board} {grid} {character} {paths} {markers} {remaining} {withDash} {line}
      {selected} {tool} {choose} zoom={sizes[scale]} />
    {#if line && !message}
      <MapAttacks {grid} {line} {turn} {view} {select} />
    {:else}
      <div class="details" aria-live="polite">
        {#if message}
          <strong>{$t('turn.map.' + message)}</strong>
        {:else if relocating}
          {$t('turn.ground.correction')}
        {:else if attacking}
          {selected === grid.actor ? $t('turn.map.notSelf') : $t('turn.map.aimDetail')}
        {:else if editing}
          {$t(tool === 'place' ? 'turn.map.placeHint' : 'turn.map.editHint')}
        {:else if selected !== null}
          <div class="destination">
            <b>{cellName(grid, selected)}</b>
            {#if markers.has(selected)}<span>{markers.get(selected).join(' · ')}</span>{/if}
            {#if turn.waiting}{$t('turn.offTurn')}
            {:else if selected === grid.actor}{$t('turn.map.you')}
            {:else if !route}{$t('turn.map.blocked')}
            {:else}
              <span>{$t('turn.map.distance')} <b>{formatDistance(route.feet, $distanceUnit)}</b></span>
              <span>{$t('turn.map.cost')} <b>{formatDistance(route.cost, $distanceUnit)}</b></span>
              {#if canMove || canDash}
                <span>{$t('turn.map.left')} <b>{formatDistance((canDash ? withDash : remaining) - route.cost, $distanceUnit)}</b></span>
                {#if canDash}{$t('turn.map.needsDash')}{/if}
              {:else}{$t('turn.reasons.noMove')}{/if}
            {/if}
          </div>
        {:else if turn.waiting}{$t('turn.offTurn')}
        {:else}
          {format($t('turn.map.hint'), { step: formatDistance(square, $distanceUnit) })}
        {/if}
        {#if tool === 'move' && move.rate > 1}
          <span class="rate">{format($t('turn.rate'), { rate: move.rate })}</span>
        {/if}
      </div>
    {/if}
    <div class="commands">
      {#if relocating}
        <button class="btn" on:click={() => mode('move')}>{$t('common.cancel')}</button>
      {:else if selected !== null && !attacking}
        <button class="btn" on:click={() => mode('move')}>{$t('common.cancel')}</button>
        {#if groundHere.length || selected === grid.actor}
          <button class="btn keep-label" aria-haspopup="dialog" on:click={() => weaponsOpen = true}>
            <RuleIcon type="dagger" size={16} /> {$t('turn.map.weapons')}
          </button>
        {/if}
        {#if canDash}
          {#each dashes as dash}
            <button class="btn btn-accent" on:click={() => confirm(dash.id)}>
              {$t('turn.map.dashMove')} · {$t('turn.' + dash.group)}
            </button>
          {/each}
        {:else}
          <button class="btn btn-accent" disabled={!canMove} on:click={() => confirm()}>{$t('turn.map.confirm')}</button>
        {/if}
      {:else}
        <button class="btn keep-label" disabled={!canUndo} on:click={undo}>
          <RuleIcon type="undo" size={15} /> {$t('combat.undo')}
        </button>
        {#if editing}
          <button class="btn" disabled={Math.max(grid.size, rows(grid)) + 10 > maxSize} on:click={expand}>{$t('turn.map.expand')} · {grid.size} × {rows(grid)}</button>
          <button class="btn btn-accent" on:click={() => mode('move')}>{$t('turn.map.done')}</button>
        {:else}
          <button class="btn keep-label" aria-haspopup="dialog" on:click={() => weaponsOpen = true}>
            <RuleIcon type="dagger" size={16} /> {$t('turn.map.weapons')}
            {#if groundHere.length} · {groundHere.length}{/if}
          </button>
          <button class="btn" on:click={close}>{$t('turn.map.back')}</button>
        {/if}
      {/if}
    </div>
  </div>
</Modal>

{#if picking}<MapPicker choose={loadMap} close={() => picking = false} />{/if}

{#if weaponsOpen}
  <Modal title={$t('turn.map.weapons') + (selected != null ? ' · ' + cellName(grid, selected) : '')}
    on:close={() => weaponsOpen = false}>
    {#if groundHere.length}
      <CombatGround view={weaponView} {turn} {apply} {select} {relocate} />
    {/if}
    <CombatHands view={weaponView} {turn} {select} />
    <div class="commands">
      <button class="btn" disabled={!canUndo} on:click={undo}>{$t('combat.undo')}</button>
      <button class="btn btn-accent" on:click={() => weaponsOpen = false}>{$t('turn.map.done')}</button>
    </div>
  </Modal>
{/if}

{#if prompt}
  {@const option = prompt.option}
  <CombatPrompt {option} view={onBoard} {apply} aim={prompt.aim} initialWeapon={prompt.weapon} initialHand={prompt.side}
    concentration={character.concentration} close={() => prompt = null}
    title={option.operation ? $t('turn.names.' + option.operation) + ' · ' + option.name : option.name || $t('turn.names.' + option.id)} />
{/if}

<style>
  .map { display: flex; flex-direction: column; flex: 1; min-height: 0; gap: 10px; }
  .toolbar, .status, .commands, .brushes, .key, .modes, .zoom, .key span, .destination {
    display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
  .toolbar, .status, .commands { justify-content: space-between; }
  .status { font-size: 14px; gap: 3px; }
  .status strong { max-width: 100%; }
  .status span, .details, .key { color: var(--text-muted); }
  b { color: var(--text); font-variant-numeric: tabular-nums; }
  .map .btn { font-size: 14px; min-height: 42px; letter-spacing: normal; padding: 6px 12px; }
  .zoom .btn { min-width: 40px; padding: 5px; font-size: 20px; }
  .btn[aria-pressed=true] { border-color: var(--accent); background: var(--selected-bg); color: var(--text); }
  .map .btn:disabled { opacity: .56; cursor: default; }
  .key { gap: 5px 13px; font-size: 12px; }
  i { display: inline-block; width: 12px; height: 12px; background: var(--tint);
    box-shadow: inset 0 0 0 1px #0002; border-radius: 2px; }
  .reachable { --tint: var(--success); }
  .dash { --tint: var(--warning); }
  .far { --tint: var(--danger); }
  .wall { --tint: #37353f; border: 1px solid var(--border-strong); }
  .rough { background: repeating-linear-gradient(130deg, transparent 0 2px, var(--text-muted) 2px 4px); }
  .details { font-size: 14px; line-height: 1.4; }
  .destination { gap: 4px 12px; }
  .rate { display: block; font-size: 12px; }
  @media (max-width: 500px) {
    .map { gap: 8px; }
    .map .btn { font-size: 13px; padding-inline: 8px; }
    .zoom .btn { min-width: 34px; font-size: 19px; }
    .modes .btn { padding-inline: 6px; }
    .toolbar, .modes, .zoom, .commands, .brushes { gap: 4px; }
    .key { column-gap: 9px; }
    .status, .details { font-size: 13px; }
  }
</style>
