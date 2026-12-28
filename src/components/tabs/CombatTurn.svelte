<script>
  import { useDice } from '../../stores/dice.js'
  import { getInitiative, formatMod } from '../../lib/dndCalc.js'
  import { tick } from 'svelte'
  import { t, format } from '../../i18n/index.js'
  import { character } from '../../stores/character.js'
  import { askConfirm } from '../../stores/dialog.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { formatDistance } from '../../lib/distance.js'
  import { combatOptions, superiority } from '../../lib/combatOptions.js'
  import TurnBar from './TurnBar.svelte'
  import CombatConditions from './CombatConditions.svelte'
  import Concentration from './Concentration.svelte'
  import Modal from '../ui/Modal.svelte'
  import RuleIcon from '../ui/RuleIcon.svelte'
  import { characterLabel } from '../../lib/characterCatalog.js'
  import { combatArmorClass } from '../../lib/combatState.js'
  import CombatEquipment from './CombatEquipment.svelte'
  import CombatHands from './CombatHands.svelte'
  import CombatGround from './CombatGround.svelte'
  import CombatMap from '../popups/CombatMap.svelte'
  import MapPicker from '../popups/MapPicker.svelte'
  import { offset } from '../../lib/combatGround.js'
  import { straightRoute } from '../../lib/battleGrid.js'
  import GroundDirection from '../ui/GroundDirection.svelte'
  import CombatActions from './CombatActions.svelte'
  import CombatPrompt from '../popups/CombatPrompt.svelte'
  import CombatRecovery from '../popups/CombatRecovery.svelte'
  import { hasRecovery } from '../../lib/combatSupplies.js'

  const openDice = useDice()

  const distance = (n, unit) => formatDistance(n, unit)
  const label = (o, tr) => o.handItem?.shield ? tr(o.side ? 'turn.hands.doff' : 'turn.hands.don')
    : o.operation ? tr('turn.names.' + o.operation) + ' · ' + (o.name || tr('common.unnamed'))
    : o.name || tr('turn.names.' + o.id)
  export let session
  export let compact
  export let onOpenHp
  export let onCheck
  let showLog = false
  let showMap = false
  let picking = false
  let tracker
  let prompt = null
  let weapon = ''
  let hand
  let direction = 'n'
  $: c = $character
  $: turn = c.combat
  $: view = combatOptions(c)
  $: move = view.move
  $: dice = view.pools[superiority]
  $: panel = compact ? $session.panel : ''
  $: conditions = [
    ...c.conditions.map(id => characterLabel(c, 'conditions', id)),
    ...(c.exhaustion > 0 ? [$t('combat.exhaustion') + ' ' + c.exhaustion] : []),
  ]
  $: main = !panel || ['action', 'bonus', 'reaction', 'special'].includes(panel)
  $: hasFree = view.options.some(o => o.group === 'special' && !o.operation && (!turn?.waiting || o.offTurn))
  $: activePrompt = prompt === 'correct' ? { id: prompt } : prompt === 'finish' ? null : prompt

  async function reveal() {
    await tick()
    if (compact) window.scrollTo({ top: 0 })
    else tracker?.scrollIntoView({ block: 'start' })
  }

  function navigate(key) {
    session.selectPanel(key)
    reveal()
  }

  function toggleView() {
    session.toggleCompact()
    reveal()
  }

  let lastAdvance = -Infinity
  function advance() {
    // The same button changes meaning immediately. Ignore an accidental double tap.
    const now = performance.now()
    if (now - lastAdvance < 400) return
    lastAdvance = now
    apply(turn.waiting ? 'next' : 'end')
  }

  function apply(id, input) {
    prompt = null
    if (!session.apply(id, input)) return
    if (['start', 'next', 'end'].includes(id) || (compact && !['move', 'approach', 'locate', 'terrain', 'correct', 'stand'].includes(id))) reveal()
  }

  function startOnMap(grid) {
    picking = false
    apply('start', { grid })
    showMap = true
  }

  function undo() {
    if (session.undo() && compact) reveal()
  }

  function select(o, selected = '', side) {
    if ((!turn && !o.operation && o.id !== 'attack') || o.reason) return
    weapon = selected
    hand = side
    if (o.weapons || o.die || o.mastery || o.item || o.spell || (o.operation && o.cost === 'action') ||
        ['ready', 'lay_on_hands'].includes(o.id)) prompt = o
    else apply(o.id, { hand, groundId: o.pickup?.location.source.groundId })
  }

  async function finish() {
    if (hasRecovery(turn)) {
      prompt = 'finish'
      return
    }
    const original = $character
    if (await askConfirm($t('turn.confirmFinish'), { confirmLabel: $t('turn.finish') }) &&
        original === $character) apply('finish')
  }

  function logLine(row, tr, unit) {
    const key = 'turn.names.' + row.id
    const name = tr(key)
    return [name === key ? '' : name, row.name, row.hand && tr('turn.hands.' + row.hand), row.mode && tr('turn.' + row.mode),
      typeof row.hit === 'boolean' && tr(row.hit ? 'turn.hit' : 'turn.miss'), row.detail,
      row.feet != null && distance(row.feet, unit),
      row.direction && tr('turn.ground.' + row.direction),
      row.cost != null && row.cost !== row.feet && format(tr('turn.cost'), { distance: distance(row.cost, unit) }),
    ].filter(Boolean).join(' · ')
  }
</script>

{#if turn && !compact}
  <CombatEquipment {view} {select} ac={combatArmorClass(c)} active />
{/if}

<section class="card tracker no-print" class:compact bind:this={tracker} aria-label={$t('turn.title')}>
  {#if !turn}
    <div class="start">
      <div><h2><RuleIcon type="class" /> {$t('turn.title')}</h2><p>{$t('turn.intro')}</p></div>
      <button class="btn keep-label" aria-haspopup="dialog" on:click={() => openDice({ kind: 'initiative' })}>
        <RuleIcon type="dice" /> {$t('combat.initiative')} {formatMod(getInitiative(c))}
      </button>
      <button class="btn keep-label" aria-haspopup="dialog" on:click={() => picking = true}>
        <RuleIcon type="map" size={17} /> {$t('master.start')}
      </button>
      <button class="btn btn-accent" on:click={() => apply('start')}>{$t('turn.start')}</button>
      <a class="btn keep-label join" href="#tavolo"><RuleIcon type="network" size={17} /> {$t('live.join')}</a>
    </div>
    {#if picking}<MapPicker choose={startOnMap} close={() => picking = false} />{/if}
    {#if view.pools.action_surge && view.attacksPerAction > 1}
      <details class="surge">
        <summary>{$t('turn.names.action_surge')} · {format($t('turn.surgeTotal'), {
          n: view.attacksPerAction, total: 2 * view.attacksPerAction,
        })}</summary>
        <p>{$t('turn.surgeRule')}</p>
      </details>
    {/if}
    <Concentration {onCheck} />
    <CombatEquipment {view} {select} ac={combatArmorClass(c)} active={false} />
  {:else}
    {#if compact}
      <TurnBar character={c} {view} {session} {navigate} {onOpenHp} {toggleView} {undo}
        {advance} openLog={() => showLog = true} />
    {:else}
      <div class="top">
        <h2><RuleIcon type="class" /> {format($t('turn.number'), { n: turn.turn })}</h2>
        <button class="btn keep-label" aria-haspopup="dialog" on:click={() => showMap = true}>
          <RuleIcon type="map" size={16} /> {$t('turn.map.short')}
        </button>
        <button class="btn keep-label" on:click={toggleView}><RuleIcon type="compact" size={16} /> {$t('turn.compactView')}</button>
        <button class="btn undo" disabled={!$session.canUndo} on:click={undo}>↶ {$t('combat.undo')}</button>
        <button class="btn btn-accent" on:click={advance}>{$t(turn.waiting ? 'turn.next' : 'turn.end')}</button>
      </div>
      <div class="status" aria-live="polite">
        {#each ['action', 'bonus', 'reaction'] as key}
          {@const left = key === 'action' ? view.actions : Number(!turn[key])}
          {@const open = !view.disabled && (key === 'reaction' || !turn.waiting) && (left > 0 || (key === 'action' && turn.attacks > 0))}
          <button class:open disabled={turn.waiting && key !== 'reaction'} on:click={() => navigate(key)}><span aria-hidden="true">{open ? '●' : '○'}</span> {$t('turn.' + key)}
            {#if key === 'action'} {turn.waiting ? 0 : left}/{turn.surge ? 2 : 1}{/if}
            <span class="sr-only">{$t(open ? 'turn.available' : 'turn.unavailable')}</span>
          </button>
        {/each}
      </div>
    {/if}
    <Concentration {onCheck} />
    {#if compact}
      <div class="tools" role="group" aria-label={$t('turn.tools')}>
        <button type="button" aria-haspopup="dialog" on:click={() => showMap = true}>
          <RuleIcon type="map" size={16} /> {$t('turn.map.short')}
        </button>
        {#each ['hands', 'conditions', 'special'] as key}
          <button type="button" aria-pressed={panel === key} aria-controls="turn-panel" on:click={() => navigate(key)}>
            <RuleIcon type={key === 'hands' ? 'gear' : key === 'conditions' ? 'flag' : 'gem'} size={16} />
            {$t(key === 'hands' ? 'turn.shortHands' : key === 'conditions' ? 'combat.conditions' : 'turn.special')}
            {#if key === 'conditions' && conditions.length}<b>{conditions.length}</b>{/if}
          </button>
        {/each}
      </div>
      {#if conditions.length && panel !== 'conditions'}
        <button class="effects" on:click={() => navigate('conditions')}>
          <RuleIcon type="flag" size={16} /> {conditions.join(' · ')}
        </button>
      {/if}
    {/if}
    {#if !turn.waiting && turn.attacks}
      <p class="continuation" aria-live="polite">{format($t('turn.continueAttack'), { n: turn.attacks, total: view.attacksPerAction })}</p>
    {/if}
    {#if view.disabled}<p class="notice">{$t('turn.reasons.incapacitated')}</p>
    {:else if turn.waiting}<p class="notice">{$t('turn.offTurn')}</p>{/if}
    {#if turn.ready}
      <div class="notice ready">
        <div><strong>{$t('turn.prepared')}</strong><br />{turn.ready.trigger} → {turn.ready.response}</div>
        <button class="btn" on:click={() => apply('cancelReady')}>{$t('turn.drop')}</button>
      </div>
    {/if}
    {#if turn.stoppedTarget}<p class="notice">{$t('turn.stopped')}</p>{/if}
    {#if turn.protecting}<p class="notice">{format($t('turn.protecting'), { step: distance(5, $distanceUnit) })}</p>{/if}
    {#if turn.defense || turn.evasive || turn.allyDefense}
      <p class="notice">{#if turn.defense || turn.evasive}{$t('combat.ac')} +{turn.defense + turn.evasive} {/if}{#if turn.allyDefense}{$t('turn.allyAC')} +{turn.allyDefense} {/if} · {$t('turn.expires')}</p>
    {/if}
    {#if !compact || (!turn.waiting && main)}
      <div class="movement">
        <div class="meter">
          <button class="edit" aria-label={$t('turn.remaining') + ' · ' + distance(move.remaining, $distanceUnit)} disabled={turn.waiting || !move.total} on:click={() => prompt = 'correct'}>
            <span>{$t(compact ? 'turn.moveShort' : 'turn.remaining')}</span><b>{distance(move.remaining, $distanceUnit)} / {distance(move.total, $distanceUnit)}</b>
            <RuleIcon type="edit" size={14} />
          </button>
          <progress value={move.remaining} max={move.total || 1} aria-label={$t('turn.remaining')}></progress>
          {#if turn.spent && !compact}
            <p>{format($t('turn.spentMovement'), { distance: distance(turn.spent, $distanceUnit) })}</p>
          {/if}
        </div>
        {#if !turn.waiting}
          <div class="walk">
            {#if turn.grid || view.ground.length}<GroundDirection bind:direction movement />{/if}
            {#each [5, 10] as n}
              {@const cost = turn.grid ? straightRoute(turn.grid, offset(n, direction), move)?.cost : n * move.rate}
              <button class="btn" disabled={cost == null || move.remaining < cost}
                title={cost == null ? $t('turn.map.blocked') : format($t('turn.cost'), { distance: distance(cost, $distanceUnit) })}
                on:click={() => apply('move', { feet: n, direction })}>
                +{distance(n, $distanceUnit)}
                {#if cost > n * move.rate} · {format($t('turn.cost'), { distance: distance(cost, $distanceUnit) })}{/if}
              </button>
            {/each}
            <button class="btn" class:selected={turn.difficult} aria-pressed={turn.difficult} aria-label={$t('turn.difficult')} on:click={() => apply('terrain')}>{$t(compact ? 'turn.terrainShort' : 'turn.difficult')}</button>
            {#if move.prone}
              <button class="btn" disabled={!move.speed || move.remaining < move.stand} on:click={() => apply('stand')}>
                {$t('turn.names.stand')} · {distance(move.stand, $distanceUnit)}
              </button>
            {/if}
          </div>
        {/if}
      </div>
      {#if move.rate > 1 && !turn.waiting}<p>{format($t('turn.rate'), { rate: move.rate })}</p>{/if}
    {/if}
    {#if !compact}
      <div class="recap" aria-live="polite">
        {#if turn.log.length}
          <details>
            <summary>{logLine(turn.log.at(-1), $t, $distanceUnit)}</summary>
            <ol>{#each turn.log as row}<li>{logLine(row, $t, $distanceUnit)}</li>{/each}</ol>
          </details>
        {/if}
      </div>
    {/if}
  {/if}
  <div id="turn-panel">
    {#if turn && view.ground.length && panel !== 'conditions'}
      <CombatGround {view} {turn} {select} {apply} />
    {/if}
    {#if !compact || panel === 'hands'}<CombatHands {view} {turn} {select} />{/if}
    {#if panel === 'hands'}
      <CombatEquipment {view} {select} ac={combatArmorClass(c)} active />
    {:else if panel === 'conditions'}
      <CombatConditions compact done={() => navigate(turn.waiting ? 'reaction' : 'action')} />
    {:else}
      {#if dice}
        <p class="pool">{$t('turn.superiority')} · {dice.remaining}/{dice.total} {dice.die}</p>
      {/if}
      {#if panel === 'special' && !hasFree}<p>{$t('turn.noFree')}</p>{/if}
      {#key panel}
        <CombatActions {session} {turn} {view} {select} {label} {panel} />
      {/key}
    {/if}
  </div>
  {#if turn}
    {#if compact && turn.log.length}
      <button class="last" on:click={() => showLog = true} aria-haspopup="dialog">
        <RuleIcon type="book" size={17} /> <span>{logLine(turn.log.at(-1), $t, $distanceUnit)}</span>
      </button>
    {/if}
    <footer>
      {#if compact}
        <button class="btn" on:click={toggleView}>{$t('turn.fullView')}</button>
      {/if}
      <button class="btn" on:click={finish}>{$t('turn.finish')}</button>
    </footer>
    {#if showMap}
      <CombatMap character={c} {view} {session} close={() => showMap = false} />
    {/if}
    {#if showLog}
      <Modal title={$t('turn.log')} on:close={() => showLog = false}>
        {#if turn.log.length}
          <ol>{#each turn.log as row}<li>{logLine(row, $t, $distanceUnit)}</li>{/each}</ol>
        {:else}
          <p>{$t('turn.emptyLog')}</p>
        {/if}
        <button class="btn" on:click={() => { showLog = false; finish() }}>{$t('turn.finish')}</button>
      </Modal>
    {/if}
    {#if prompt === 'finish'}
      <CombatRecovery character={c} confirm={recovery => apply('finish', { recovery })} close={() => prompt = null} />
    {/if}
  {/if}
  {#if activePrompt}
    <CombatPrompt preview={!turn} concentration={c.concentration} option={activePrompt} title={label(activePrompt, $t)}
      initialWeapon={weapon} initialHand={hand} {view} {apply} close={() => prompt = null} />
  {/if}
</section>

<style>
  .join { text-decoration: none; }
  .tracker { container-type: inline-size; padding: 14px; margin-bottom: 12px; scroll-margin-top: 56px; overflow-wrap: anywhere; }
  .start { margin-bottom: 12px; }
  .tracker.compact { padding: 0 12px 12px; border-top: 0; }
  .compact :global(.dock) { margin-inline: -12px; }
  .tools { display: flex; flex-wrap: wrap; gap: 3px; margin: 4px 0; }
  .tools button { display: flex; align-items: center; justify-content: center; gap: 4px; flex: auto; min-height: 44px;
    color: var(--text-muted); background: transparent; padding: 4px; cursor: pointer; border: 0; border-radius: var(--radius-sm);
    font: 600 12px/1.3 var(--font-body); }
  .tools button[aria-pressed=true], .tools button:hover { color: var(--ink); background: var(--selected-bg); }
  .tools b { color: var(--ink); }
  .compact .movement { display: grid; grid-template-columns: minmax(0,1fr) auto; gap: 8px; align-items: center;
    border-block: 1px solid var(--border); padding-block: 8px; }
  .compact .meter { position: relative; }
  .compact .edit { flex-wrap: wrap; row-gap: 1px; min-height: 44px; padding-bottom: 7px; font-size: 12px; }
  .compact .edit b { font-size: 14px; }
  .compact progress { margin-top: -6px; height: 5px; pointer-events: none; }
  .compact .walk .btn { padding-inline: 8px; }
  .effects { display: flex; align-items: center; gap: 7px; color: var(--text); background: color-mix(in srgb,var(--warning) 13%,var(--surface));
    width: 100%; padding: 6px 10px; min-height: 44px; margin-bottom: 6px; border: 0; border-radius: var(--radius);
    text-align: left; font: 600 13px var(--font-body); cursor: pointer; }
  .last { display: flex; align-items: center; gap: 8px; min-height: 44px; width: 100%; margin-top: 6px; padding: 4px 0; cursor: pointer;
    background: transparent; border: 0; color: var(--ink); text-align: left; font: 600 13px var(--font-body); }
  .last span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .compact footer { border-top: 1px solid var(--border); padding-top: 10px; justify-content: space-between; }
  @container (max-width: 520px) {
    .compact .edit span { width: 100%; text-align: left; }
    .compact .edit b { margin-left: 0; font-size: 13px; }
    .compact .walk { max-width: 196px; }
    .compact .walk .btn { padding-inline: 6px; }
  }
  @container (max-width: 310px) {
    .compact .movement { grid-template-columns: 1fr; gap: 3px; }
    .compact .walk { max-width: none; }
    .compact .edit span { width: auto; }
    .compact .edit b { margin-left: auto; }
    .tools button :global(svg) { display: none; }
  }
  @media (min-width: 620px) and (max-height: 480px) {
    .tracker.compact { display: grid; grid-template-columns: minmax(0, 1fr) minmax(305px, 1.15fr); }
    .tracker.compact > :global(*) { grid-column: 1 / -1; }
    .tracker.compact .tools:has(+ .movement) { grid-column: 1; margin-right: 8px; }
    .tracker.compact .tools + .movement { grid-column: 2; padding-block: 4px; }
    .compact .edit span { width: 100%; text-align: left; }
    .compact .edit b { margin-left: 0; font-size: 13px; }
    .compact .walk { max-width: 196px; gap: 4px; }
    .compact .walk .btn { padding-inline: 6px; font-size: 12px; }
  }
  .start, .top, .ready, .movement, .walk, footer { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
  .start, .ready, .movement { justify-content: space-between; }
  .start div, .ready div { flex: 1 1 210px; }
  .surge { font-size: 13px; margin-top: 6px; }
  .surge summary { color: var(--ink); font-weight: 600; cursor: pointer; padding: 8px 0; }
  h2 { margin: 0; display: flex; align-items: center; gap: 7px; font: 700 19px/1.3 var(--font-title); }
  h2 :global(svg) { color: var(--ink); flex: none; }
  h2 { margin-right: auto; }
  .continuation, .pool { color: var(--ink); font-weight: 650; margin: 8px 0; }
  p, .notice { margin: 5px 0 0; font-size: 13px; line-height: 1.5; color: var(--text-muted); }
  .notice { margin: 10px 0; border-left: 3px solid var(--accent); background: var(--selected-bg); padding: 7px 10px; color: var(--text); }
  .btn { min-height: 44px; padding: 8px 11px; letter-spacing: normal; }
  button:disabled { opacity: .85; color: var(--text-muted); border-color: var(--border); cursor: default; }
  .status { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 5px; margin: 12px 0; }
  .status button { border: 0; min-height: 44px; cursor: pointer; font: inherit; font-size: 13px; font-weight: 650; text-align: center; background: var(--surface-2); color: var(--text-muted); border-radius: var(--radius-sm); padding: 8px 3px; }
  .status .open { background: color-mix(in srgb, var(--success) 10%, var(--surface)); color: var(--text); }
  .open span { color: var(--success); }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .meter { flex: 1 1 255px; }
  .walk .btn { font-variant-numeric: tabular-nums; }
  .edit { padding: 0; width: 100%; background: transparent; border: 0; display: flex; align-items: center; color: var(--text); gap: 6px; font: 500 14px var(--font-body); cursor: pointer; }
  .edit b { margin-left: auto; font-variant-numeric: tabular-nums; }
  progress { display: block; width: 100%; margin-top: 5px; height: 9px; border: 0; border-radius: 6px; overflow: hidden; background: var(--surface-2); }
  progress::-webkit-progress-bar { background: var(--surface-2); }
  progress::-webkit-progress-value { background: var(--ink); }
  .walk .btn { flex: auto; }
  .selected { background: var(--selected-bg); border-color: var(--ink); color: var(--ink); }
  .recap { font-size: 13px; color: var(--text-muted); }
  .recap details { margin-top: 9px; }
  summary { cursor: pointer; padding: 6px 0; color: var(--ink); font-weight: 600; }
  ol { padding-left: 22px; margin: 4px 0 0; line-height: 1.7; }
  footer { margin-top: 12px; justify-content: flex-end; }
  footer button { background: none; color: var(--text-muted); }
  @container (max-width: 570px) {
    .walk { width: 100%; gap: 5px; }
    .btn { font-size: 13px; padding-inline: 8px; }
    .top { gap: 5px; }
    h2 { font-size: 17px; }
    .status button, .walk .btn { font-size: 12px; }
    .start .btn { width: 100%; }
  }
  @container (max-width: 330px) {
    .top h2 { width: 100%; }
    .top .btn { flex: auto; }
  }
</style>
