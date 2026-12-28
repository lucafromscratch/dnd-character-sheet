<script>
  import { onDestroy } from 'svelte'
  import { t, format } from '../../i18n/index.js'
  import { archiveRows, normalizeCharacter } from '../../stores/archive.js'
  import { fullCharacter } from '../../lib/characterArchive.js'
  import { askConfirm } from '../../stores/dialog.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { createGuest, inviteDetails } from '../../stores/liveTable.js'
  import { createSheetSync, linkProfile } from '../../stores/tableSheet.js'
  import SheetSync from './SheetSync.svelte'
  import TableCounters from './TableCounters.svelte'
  import TableGear from './TableGear.svelte'
  import GiveItem from './GiveItem.svelte'
  import LifeStatus from './LifeStatus.svelte'
  import AidPanel from './AidPanel.svelte'
  import { lifeOf } from '../../lib/tableLife.js'
  import TacticsPanel from './TacticsPanel.svelte'
  import ReactionPanel from './ReactionPanel.svelte'
  import Defenses from './Defenses.svelte'
  import PowerResult from './PowerResult.svelte'
  import { defense, incapacitated, speedOf } from '../../lib/tableEffects.js'
  import { canReact } from '../../lib/tableReactions.js'
  import { attacksLeft, attackStatus, publicProfile } from '../../lib/liveTable.js'
  import { formatDistance } from '../../lib/distance.js'
  import { formatMod } from '../../lib/dndCalc.js'
  import { fromSheet } from '../../lib/creatures.js'
  import { activeOf, eligible, encounterPaths, encounterTarget } from '../../lib/encounter.js'
  import { cellName } from '../../lib/battleGrid.js'
  import EncounterBoard from './EncounterBoard.svelte'
  import StrikeResult from './StrikeResult.svelte'
  import RuleIcon from '../ui/RuleIcon.svelte'

  export let invite
  export let close
  const sync = createSheetSync()
  const guest = createGuest(sync.sync)
  onDestroy(guest.destroy)
  let url = invite || history.state?.tableInvite || ''
  let destination = null
  let targetId
  let sheet = ''
  let link = true
  let preparing = false
  let feedback = ''
  let selectionVersion
  let tactics, aim
  function reconnect(remember = false) {
    const details = inviteDetails(url.trim())
    if (!details) { feedback = 'invalid'; return }
    feedback = ''
    // Keep a pasted invitation on this history entry only. Reloading must
    // stay on the origin with the player's archive. Leaving clears the entry.
    if (remember) {
      const tableInvite = details.origin + '/#tavolo=' + details.key
      history.replaceState({ ...history.state, tableInvite }, '', '#tavolo')
    }
    guest.join(details)
  }
  if (url) reconnect()
  $: sheets = $archiveRows.filter(r => !r.trashedAt)
  $: state = $guest.state
  $: me = state?.participants.find(p => p.id === $guest.id)
  $: active = state && activeOf(state)
  $: ready = $guest.status === 'connected' && !$guest.pending && !preparing
  $: turn = !!me && !state.finished && !state.interrupt && me === active && !me.out && state.participants.some(eligible)
  $: acting = ready && turn && me.hp > 0 && !incapacitated(me)
  $: paths = acting ? encounterPaths(state) : new Map()
  $: remaining = acting ? Math.max(0, speedOf(me) - state.spent) : 0
  $: if (!turn) aim = null
  $: if (selectionVersion !== $guest.version) {
    selectionVersion = $guest.version
    targetId = null
    destination = null
    feedback = ''
  }
  $: target = state?.participants.find(p => p.id === targetId)
  $: line = target && acting && encounterTarget(state, targetId)
  $: route = paths.get(destination)
  $: left = me ? attacksLeft(state, me) : 0

  function choose(cell, occupant) {
    if (!acting) return
    if ($guest.error) guest.clearError()
    feedback = ''
    destination = null
    targetId = null
    if (aim && tactics) return tactics.pick(cell)
    if (occupant && occupant !== me) targetId = occupant.id
    else if (cell !== me.cell) {
      if (!paths.get(cell)?.cost) feedback = 'blocked'
      else destination = cell
    }
  }
  async function end() {
    const version = $guest.version
    if (await askConfirm($t('live.endConfirm'), { danger: false, confirmLabel: $t('turn.end') }) &&
        version === $guest.version && turn) guest.send('next')
  }
  async function offer() {
    const row = sheets.find(r => r.sheet.meta.id === sheet)
    if (!row) return
    const version = $guest.version
    if (!await askConfirm($t(link ? 'live.offerConfirm' : 'live.copyConfirm'),
        { danger: false, confirmLabel: $t('live.offer') }) || version !== $guest.version || state.round) return
    preparing = true
    try {
      const source = link ? await linkProfile($guest.owner, row, $t)
        : fromSheet(normalizeCharacter((await fullCharacter(row)).sheet), $t)
      const profile = publicProfile(source)
      if (!profile) { feedback = 'invalidProfile'; return }
      if (version === $guest.version && !state.round) guest.send('offer', { profile })
    } catch { feedback = 'syncFailed' }
    finally { preparing = false }
  }
  async function leave() {
    await sync.settled()
    close()
  }
</script>

{#if !me}
  <section class="welcome">
    <form on:submit|preventDefault={() => reconnect(true)}>
      <RuleIcon type="network" size={36}/>
      <h1>{$t('live.join')}</h1>
      <label>{$t('live.invite')}
        <input type="url" required autocomplete="off" placeholder="https://…/#tavolo=…" bind:value={url} />
      </label>
      <p role="status">{$t('live.' + (feedback || $guest.status))}</p>
      <button class="btn btn-accent" disabled={!url || $guest.status === 'connecting'}>{$t('live.enter')}</button>
      <button type="button" class="btn" on:click={close}>{$t('common.cancel')}</button>
    </form>
  </section>
{:else}
  <div class="game">
    <header>
      <button class="btn" on:click={leave}><span aria-hidden="true">←</span> {$t('live.leave')}</button>
      <h1>{state.name}</h1>
      <span class="online" class:warning={$guest.status !== 'connected'} role="status">● {$t('live.' + $guest.status)}</span>
      {#if $guest.status !== 'connected'}<button class="btn" on:click={() => reconnect()}>{$t('common.retry')}</button>{/if}
    </header>
    <div class="turn">
      <strong>{state.finished ? $t('encounter.ended') : active ? $t('encounter.round') + ' ' + state.round : $t('encounter.setup')}</strong>
      {#if state.interrupt}
        <b>{state.interrupt.trigger === 'gift' ? $t('trade.wait') : state.interrupt.trigger === 'spirit' ? $t('returning.wait')
          : state.interrupt.id === me.id ? $t('responses.yours') : $t('responses.waiting')}</b>
      {:else if turn}
        <b>{$t('live.yourTurn')}</b>
        {#if me.hp}
          <span>{$t('turn.moveShort')} {formatDistance(Math.max(0, speedOf(me) - state.spent), $distanceUnit)} · {$t('live.left')} {left}</span>
        {:else}<b>{$t('rescue.' + lifeOf(me))}</b>{/if}
        <button class="btn btn-accent" disabled={!ready} on:click={end}>{$t('turn.end')}</button>
      {:else if active && !state.finished}
        <span>{format($t('live.wait'), { name: active.name })}</span>
      {:else if !state.finished}
        <span>{$t('live.waitStart')}</span>
      {/if}
    </div>
    <div class="layout">
      <section class="stage">
        <ReactionPanel {state} {ready} {me} submit={index => guest.send('react', { index })}/>
        {#if turn && me.hp}
          <TacticsPanel bind:this={tactics} bind:aim {state} {ready} version={$guest.version} submit={guest.send}/>
        {/if}
        <EncounterBoard {state} selected={target || active || me} {paths} {destination} {remaining} {choose} {aim} />
        {#if $guest.pending}<p role="status">{$t('live.sending')}</p>
        {:else if $guest.error || feedback}<p role="alert">{$t('live.' + ($guest.error || feedback))}</p>
        {:else if !aim && route}
          <div class="row">
            <b>{cellName(state.grid, destination)} · {$t('turn.map.cost')} {formatDistance(route.cost, $distanceUnit)}</b>
            <button class="btn" on:click={() => destination = null}>{$t('common.cancel')}</button>
            <button class="btn btn-accent" disabled={route.cost > remaining} on:click={() => guest.send('move', { cell: destination })}>
              {route.cost > remaining ? $t('turn.map.far') : $t('turn.map.confirm')}
            </button>
          </div>
        {:else if !aim && target && acting}
          <div class="row">
            <strong>{$t('turn.map.target')} · {target.name} {line ? ' · ' + formatDistance(line.feet, $distanceUnit) : ''}</strong>
            <button class="btn" on:click={() => targetId = null}>{$t('common.cancel')}</button>
          </div>
          <LifeStatus p={target} round={state.round}/>
          <GiveItem {state} actor={me} {target} {ready} submit={data => guest.send('grip', data)}/>
          <AidPanel {state} actor={me} {target} {ready} submit={data => guest.send('aid', data)}/>
          {#if lifeOf(target) !== 'dead'}
            <div class="weapons">
              {#each me.attacks as attack, i}
                {@const status = attackStatus(state, targetId, attack)}
                <button class="btn keep-label weapon" disabled={!['normal','long'].includes(status)}
                  on:click={() => guest.send('attack', { target: targetId, attack: i })}>
                  <RuleIcon type="sword" size={18} />
                  <span>{$t('turn.map.attack')} · {attack.name || $t('turn.unarmed')} {formatMod(attack.hit)}
                    <small>{attack.damage}{attack.remaining != null ? ' · ×' + attack.remaining : ''}
                      {attack.damageType ? ' · ' + $t('wards.types.' + attack.damageType) : ''}
                      {status === 'normal' ? '' : ' · ' + $t('live.' + status)}</small>
                  </span>
                </button>
              {/each}
            </div>
          {/if}
        {:else if acting && !aim}
          <p>{$t('live.hint')}</p>
        {:else if turn && !me.hp}<p>{$t('live.down')}</p>
        {:else if turn && incapacitated(me)}<p>{$t('turn.reasons.incapacitated')}</p>{/if}
        {#if state.lastStrike}<StrikeResult strike={state.lastStrike}/>{/if}
        <TableGear ground {state} actor={me} {ready} submit={data => guest.send('grip', data)}/>
        <PowerResult {state} trade={me.tradeResult}/>
      </section>
      <aside>
        <div class="mine">
          <strong>#{me.number} {me.name}</strong>
          <LifeStatus p={me} round={state.round}/>
          <span>{me.hp}/{me.maxHp} {$t('encounter.hp')}{me.temp ? ' +' + me.temp : ''} · {$t('encounter.ac')} {defense(me)}</span>
          {#if state.round && !state.finished}
            <small>{me.reacted ? $t('responses.spent') : $t(canReact(state, me) ? 'responses.available' : 'responses.blocked')}</small>
          {/if}
          <Defenses p={me}/>
          {#each me.attacks as a}
            <small>{a.name || $t('turn.unarmed')} {formatMod(a.hit)} · {a.damage}{a.remaining != null ? ' · ×' + a.remaining : ''}
              {a.damageType ? ' · ' + $t('wards.types.' + a.damageType) : ''}</small>
          {/each}
        </div>
        <SheetSync {sync} participant={me} owner={$guest.owner}/>
        <TableGear {state} actor={me} {ready} submit={data => guest.send('grip', data)}/>
        <TableCounters {state} participant={me} {ready} spend={(index, amount) => guest.send('use', { index, amount })}/>
        {#if !state.round && sheets.length}
          <label>{$t('encounter.sheet')}
            <select bind:value={sheet}>
              <option value="">{$t('live.choose')}</option>
              {#each sheets as row}
                <option value={row.sheet.meta.id}>{row.sheet.name || $t('common.unnamed')}</option>
              {/each}
            </select>
          </label>
          <label class="link"><input type="checkbox" bind:checked={link} /> {$t('live.link')}</label>
          <button class="btn" disabled={!ready || !sheet} on:click={offer}>{$t('live.offer')}</button>
        {/if}
        <h2>{$t('encounter.order')}</h2>
        {#each state.participants as p (p.id)}
          <div class="member" class:active={p === active && !state.finished}>
            <b>{p.initiative ?? '—'}</b>
            <strong class={p.team}>{p.number}</strong>
            <span>{p.name}{p === me ? ' · ' + $t('live.you') : ''}<LifeStatus {p} compact/></span>
            <small>{p.cell == null ? '—' : cellName(state.grid, p.cell)}</small>
          </div>
        {/each}
      </aside>
    </div>
  </div>
{/if}

<style>
  .welcome { display: grid; min-height: 100dvh; place-items: center; padding: 16px; }
  form, label, .mine { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
  form { width: min(460px, 100%); background: var(--surface); padding: 24px; border-radius: var(--radius-lg);
    border: 1px solid var(--border); box-shadow: var(--shadow); gap: 15px; }
  input, select { font-size: 16px; min-width: 0; width: 100%; }
  .link { display: flex; align-items: center; }
  .link input { width: 18px; height: 18px; flex-shrink: 0; }
  h1, h2, p { margin: 0; overflow-wrap: anywhere; }
  h1 { font-size: 21px; flex: 1; }
  h2 { font-size: 17px; margin-top: 6px; }
  p, small { color: var(--text-muted); line-height: 1.5; }
  .game, aside, .stage { display: flex; flex-direction: column; min-width: 0; gap: 10px; }
  .game { height: 100dvh; min-height: 610px; padding: max(12px, env(safe-area-inset-top)) 14px max(14px, env(safe-area-inset-bottom)); font-size: 14px; }
  header, .turn, .row, .weapons { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
  .online { color: var(--success); }
  .warning, [role=alert] { color: var(--danger); }
  .turn { padding: 10px 14px; border-radius: var(--radius); background: linear-gradient(110deg, #211844, #41306e); color: white; min-height: 55px; }
  .turn strong { font: bold 19px Georgia, serif; color: #ffde9e; }
  .turn button { margin-left: auto; }
  .layout { flex: 1; display: grid; min-height: 0; grid-template-columns: minmax(0, 1fr) 295px; grid-template-rows: minmax(0, 1fr); gap: 12px; }
  .stage, aside { overflow-y: auto; }
  .stage :global(.board) { min-height: 270px; }
  .row b, .row strong { margin-right: auto; overflow-wrap: anywhere; }
  .weapon { text-align: left; letter-spacing: normal; }
  .weapon small { display: block; }
  button:disabled { opacity: .55; cursor: default; }
  aside { background: var(--surface); border-radius: var(--radius); border: 1px solid var(--border); padding: 12px; }
  .mine { border-radius: var(--radius); background: var(--selected-bg); padding: 12px; gap: 4px; overflow-wrap: anywhere; }
  .member { display: grid; grid-template-columns: 25px 27px 1fr auto; align-items: center; padding: 9px;
    background: var(--surface-2); gap: 6px; border: 1px solid transparent; border-radius: var(--radius-sm); overflow-wrap: anywhere; }
  .member.active { border-color: var(--accent); background: var(--selected-bg); }
  .member strong { border-radius: 50%; display: grid; place-items: center; height: 27px; color: white; background: #3853a0; }
  .member .monster { background: #9c333d; border-radius: 6px; }
  .member .ally { background: #176951; }
  @media (max-width: 800px) {
    .game { height: auto; padding-inline: 8px; gap: 7px; }
    .layout { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto; }
    .stage :global(.board) { flex: none; height: clamp(300px, 46dvh, 550px); }
    .turn { gap: 5px 10px; padding: 8px; }
    .row .btn, .weapon { flex: auto; font-size: 13px; padding-inline: 8px; }
    .online { font-size: 12px; }
    h1 { font-size: 16px; }
  }
</style>
