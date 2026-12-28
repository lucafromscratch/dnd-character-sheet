<script>
  import { wholePoints } from '../ui/wholePoints.js'
  import { onDestroy, tick } from 'svelte'
  import { t, format } from '../../i18n/index.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { formatDistance } from '../../lib/distance.js'
  import { formatMod } from '../../lib/dndCalc.js'
  import { cellName } from '../../lib/battleGrid.js'
  import { activeOf, canWaitForArmor, canWaitForRite, eligible, encounterPaths, initiativeMode, ready } from '../../lib/encounter.js'
  import { createEncounterSession } from '../../lib/encounterSession.ts'
  import { integer, side } from '../../lib/creatures.js'
  import { askConfirm, dialogState, showNotice } from '../../stores/dialog.js'
  import { createHost } from '../../stores/liveTable.js'
  import { archiveRows } from '../../stores/archive.js'
  import { createSheetSync, prepareProfile } from '../../stores/tableSheet.js'
  import SheetSync from './SheetSync.svelte'
  import TableCounters from './TableCounters.svelte'
  import TableGear from './TableGear.svelte'
  import GiveItem from './GiveItem.svelte'
  import LifeStatus from './LifeStatus.svelte'
  import AidPanel from './AidPanel.svelte'
  import { lifeOf } from '../../lib/tableLife.js'
  import { attacksLeft } from '../../lib/liveTable.js'
  import { canReact } from '../../lib/tableReactions.js'
  import ReactionPanel from './ReactionPanel.svelte'
  import DamageSelect from './DamageSelect.svelte'
  import Defenses from './Defenses.svelte'
  import { defense, has, incapacitated, speedOf } from '../../lib/tableEffects.js'
  import { getRecord } from '../../lib/dataAccess.js'
  import TacticsPanel from './TacticsPanel.svelte'
  import PowerResult from './PowerResult.svelte'
  import ShareTable from './ShareTable.svelte'
  import StrikeResult from './StrikeResult.svelte'
  import RuleIcon from '../ui/RuleIcon.svelte'
  import Modal from '../ui/Modal.svelte'
  import CreatureForm from './CreatureForm.svelte'
  import EncounterBoard from './EncounterBoard.svelte'
  import EncounterAttack from './EncounterAttack.svelte'

  export let record
  export let catalog
  export let close

  const initial = record.encounter
  let selectedId = initial.activeId ?? initial.participants.find(p => p.cell == null)?.id ?? initial.participants[0]?.id
  let linking = false
  let dialog = ''
  let amount = 1
  let damageType = ''
  let critical = false
  let recover = []
  let total
  let destination = null
  let correcting = false
  let problem = ''
  let list
  let tactics, aim
  const host = createHost(record, receive)
  const session = createEncounterSession(record, {
    commit: next => host.commit(next),
    failed: phase => showNotice($t(phase === 'publish' ? 'live.publishFailed' : phase === 'link' ? 'live.syncConflict' : 'master.failed')),
    copyName: async name => await askConfirm($t('encounter.stale'), { danger: false, confirmLabel: $t('master.saveCopy') })
      ? format($t('archive.copyName'), { name }) : null,
    approve: approveProfile,
    online: id => $host.online.includes(id),
  })
  const sync = createSheetSync(() => $session.record.revision)
  onDestroy(host.destroy)
  $: busy = linking || $session.busy
  $: state = $session.record.encounter
  $: participants = state.participants
  $: for (const p of participants) {
    if (p.sheetId && p.binding) {
      const row = $archiveRows.find(r => r.sheet.meta.id === p.sheetId)
      sync.sync('master/' + $session.record.id, p, false, row && !row.trashedAt ? row.revision : null)
    }
  }
  $: selected = participants.find(p => p.id === selectedId)
  $: life = selected && lifeOf(selected)
  $: active = activeOf(state)
  $: placing = selected && (!state.round || selected.cell == null || correcting) && !state.finished
  $: paths = placing ? new Map() : encounterPaths(state)
  $: route = paths.get(destination)
  $: remaining = active ? Math.max(0, speedOf(active) - state.spent) : 0
  $: if (placing || state.finished || state.interrupt) aim = null
  $: canRoll = participants.some(p => p.initiative == null)
  $: missing = participants.filter(p => p.cell == null && !p.out).length
  $: group = selected && participants.filter(p => p.group === selected.group).length
  $: turnLabel = state.finished ? $t('encounter.ended') : active ? $t('encounter.round') + ' ' + state.round : $t('encounter.setup')

  async function leave() {
    if ($host.status !== 'idle' && !await askConfirm($t('live.stopConfirm'), { confirmLabel: $t('live.stop') })) return
    host.stop()
    await sync.settled()
    close()
  }

  function approveProfile(owner, profile) {
    const description = format($t('live.approve'), {
      owner: owner.name, name: profile.name, ac: profile.ac, hp: profile.hp, max: profile.maxHp,
      speed: formatDistance(profile.speed, $distanceUnit), count: profile.attacksPerTurn,
      weapons: profile.attacks.map(a => a.name + ' ' + formatMod(a.hit) + ' (' + a.damage + ')').join(', '),
    })
    const counters = profile.counters.map(row => row.name + ' ' + row.remaining + '/' + row.total)
    const equipment = profile.load?.map(row => row.name) ?? []
    const masteries = profile.attacks.filter(a => a.mastery).map(a => getRecord('masteryRules', a.mastery)?.name ?? a.mastery)
    const powers = [...profile.spells, ...(profile.training?.moves ?? [])].map(entry => entry.name)
    const details = [description, counters.length && $t('live.counters') + ' · ' + counters.join(', '),
      equipment.length && $t('inventory.equipment') + ' · ' + equipment.join(', '),
      powers.length && $t('powers.choose') + ' · ' + powers.join(', '),
      masteries.length && $t('powers.groups.mastery') + ' · ' + [...new Set(masteries)].join(', ')].filter(Boolean).join('\n')
    return askConfirm(details, { danger: false, confirmLabel: $t('live.accept') })
  }

  async function receive(command) {
    if (busy || $dialogState || (dialog && dialog !== 'share')) return false
    const before = state
    if (!await session.receive(command, selectedId)) return false
    return afterChange(before, command.kind === 'next' ? 'next' : 'player', command)
  }

  function reset() {
    destination = null
    correcting = false
    problem = ''
    amount = 1
    damageType = ''
    critical = false
  }
  async function select(p, reveal = false) {
    reset()
    selectedId = p?.id
    if (reveal && matchMedia('(max-width: 860px)').matches) {
      await tick()
      window.scrollTo({ top: 0 })
    }
  }

  async function apply(type, input = {}, link) {
    const before = state
    // showForm can finish linking in this same tick, before busy updates.
    if (linking || !await session.apply(type, input, selectedId, link)) return false
    return afterChange(before, type, input)
  }

  async function afterChange(before, type, input) {
    const next = $session.record.encounter
    reset()
    if (type === 'add' || type === 'place') {
      const first = type === 'add' ? next.participants.find(p => !before.participants.some(other => p.id === other.id)) :
        next.participants.find(p => p.cell == null && !p.out)
      await select(first ?? (next.round ? activeOf(next) : next.participants.find(p => p.id === input.id)), type === 'add')
    } else if (['start', 'next', 'remove'].includes(type)) {
      await select(activeOf(next) ?? next.participants[0], true)
      await tick()
      if (matchMedia('(min-width: 861px)').matches) list?.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' })
    }
    return true
  }
  async function undo() {
    const previous = await session.undo()
    if (!previous) return
    selectedId = previous.selectedId
    reset()
  }
  async function revive() {
    const before = state
    const command = { id: selected.id, amount }
    if (await askConfirm(format($t('rescue.confirmRevive'), { name: selected.name, amount }),
      { danger: false, confirmLabel: $t('combat.revive') }) && state === before) await apply('revive', command)
  }
  async function showForm(creature, count, sourceRow) {
    let prepared
    if (sourceRow) {
      if (busy) return false
      linking = true
      try {
        prepared = await prepareProfile('master/' + $session.record.id, sourceRow, $t)
        creature = { ...creature, binding: prepared.link.binding }
      } catch {
        await showNotice($t('live.syncFailed'))
        return false
      } finally { linking = false }
    }
    return dialog === 'add' ? apply('add', { creature, count }, prepared?.link) : apply('edit', { id: selectedId, creature })
  }
  async function associate(pawn, row) {
    if (busy || pawn !== selected) return false
    linking = true
    try {
      await sync.settled()
      const { profile, link } = await prepareProfile('master/' + $session.record.id, row, $t)
      if (pawn !== selected || !participants.includes(pawn)) return false
      const creature = { ...profile, name: profile.name.trim() || pawn.name, notes: pawn.notes }
      return await session.apply('edit', { id: pawn.id, creature, replaceProfile: true }, pawn.id, link)
    } finally { linking = false }
  }
  async function disconnect(pawn) {
    if (busy || pawn !== selected) return
    linking = true
    try {
      await sync.settled()
      await session.disconnect(pawn)
    } finally { linking = false }
  }
  function initiative(p) {
    select(p)
    total = p.initiative
    dialog = 'initiative'
  }
  async function submitInitiative(roll) {
    if (await apply(roll ? 'roll' : 'initiative', { id: selectedId, value: total })) dialog = ''
  }
  async function choose(cell, occupant) {
    if (busy || !participants.length || state.interrupt) return
    if (aim && tactics) return tactics.pick(cell)
    problem = ''
    // The next anchor of a large token can be inside its current footprint.
    const selfStep = !placing && !state.finished && occupant === active && active && active.cell !== cell
    if (occupant && !selfStep && (!placing || occupant.id !== selectedId)) {
      if (placing && (correcting || selected.cell == null)) problem = 'occupied'
      else select(occupant)
      return
    }
    if (state.finished) return
    if (placing) {
      if (selected.cell !== cell && !await apply('place', { id: selectedId, cell })) problem = 'occupied'
    } else if (active) {
      destination = null
      if (!paths.get(cell)?.cost) problem = 'unreachable'
      else destination = cell
    } else problem = 'pickFirst'
  }
  async function remove() {
    if (await askConfirm(format($t('encounter.remove'), { name: selected.name }), { confirmLabel: $t('common.remove') }))
      await apply('remove', { id: selectedId })
  }
  async function advanceTime() {
    const before = state
    const key = active.changing ? 'outfit' : 'returning'
    if (await askConfirm($t(key + '.waitConfirm'), { confirmLabel: $t(key + '.advance') }) && before === state) {
      await apply(active.changing ? 'waitForArmor' : 'waitForRite', { id: active.id })
    }
  }
  async function finish() {
    if (participants.some(p => p.changing) && !await askConfirm($t('outfit.stop'))) return
    if (participants.some(p => p.rite) && !await askConfirm($t('returning.stop'))) return
    if (state.ground?.length) {
      recover = []
      dialog = 'recover'
      return
    }
    if (await askConfirm($t('encounter.finishPrompt'), { confirmLabel: $t('encounter.finish') })) await apply('finish')
  }
</script>

<div class="table">
  <header>
    <button class="btn" disabled={busy} on:click={leave}>← {$t('encounter.sessions')}</button>
    <h1>{state.name}</h1>
    <small role="status">{busy ? $t('master.pending') : $t('encounter.saved')}</small>
    {#if !state.finished || $host.status !== 'idle'}
      <button class="btn keep-label" class:live={$host.status === 'connected'} on:click={() => dialog = 'share'}>
        <RuleIcon type="network" size={17} />
        {$host.status === 'idle' ? $t('live.share') : $host.status === 'connected' ? $t('live.table') + ' · ' + $host.online.length : $t('live.check')}
      </button>
    {/if}
    <button class="btn keep-label" disabled={busy || !$session.canUndo} on:click={undo}><RuleIcon type="undo" size={16}/> {$t('combat.undo')}</button>
  </header>
  <div class="turn">
    <strong>{turnLabel}</strong>
    {#if active && !state.finished}
      <button class="actor" on:click={() => select(active, true)}>#{active.number} {active.name}</button>
      <span>{$t('turn.moveShort')} {formatDistance(remaining, $distanceUnit)} / {formatDistance(speedOf(active), $distanceUnit)}</span>
      {#if !active.hp}<b>{$t('rescue.' + lifeOf(active))}</b>
      {:else if active.team === 'hero'}<span>{$t('live.left')} {attacksLeft(state, active)}</span>{/if}
      {#if canWaitForRite(state) || canWaitForArmor(state)}
        <button class="btn" disabled={busy} on:click={advanceTime}>{$t(active.changing ? 'outfit.advance' : 'returning.advance')}</button>
      {/if}
      <button class="btn btn-accent keep-label" disabled={busy || !!state.interrupt || !participants.some(eligible)} on:click={() => apply('next', { id: active.id })}>
        {$t('encounter.next')} <RuleIcon type="arrowRight" size={16}/>
      </button>
    {:else if !state.finished}
      <span>{missing ? format($t('encounter.unplaced'), { count: missing }) : canRoll ? $t('encounter.rollHintInit') :
        participants.length ? $t('encounter.check') : $t('encounter.begin')}</span>
      <button class="btn btn-accent" disabled={busy || !ready(state)} on:click={() => apply('start')}>{$t('turn.start')}</button>
    {/if}
  </div>
  <div class="workspace">
    <div class="stage">
      <ReactionPanel {state} ready={!busy} submit={index => apply('react', { id: state.interrupt.id, index })}/>
      {#if state.lastStrike}<StrikeResult strike={state.lastStrike}/>{/if}
      {#if active?.hp && !placing && !state.finished && !state.interrupt}
        <TacticsPanel bind:this={tactics} bind:aim {state} ready={!busy} version={$session.record.revision}
          submit={(kind, data) => apply(kind === 'disengage' ? kind : 'power', { ...data, id: active.id, kind })}/>
      {/if}
      <EncounterBoard {state} {selected} {paths} {destination} {remaining} {choose} {aim} />
      {#if active?.hp && selected && selected !== active && !placing && !aim && !state.finished && !state.interrupt && !incapacitated(active)}
        <GiveItem {state} actor={active} target={selected} ready={!busy}
          submit={data => apply('power', { ...data, id: active.id, kind: 'grip' })}/>
        <AidPanel {state} actor={active} target={selected} ready={!busy}
          submit={data => apply('power', { ...data, id: active.id, kind: 'aid' })}/>
      {/if}
      <TableGear ground {state} actor={active} ready={!busy}
        submit={data => apply('power', { ...data, id: active.id, kind: 'grip' })}/>
      <PowerResult {state} clear={state.finished || state.interrupt ? null : apply}/>
      {#if !state.finished && !aim && !state.interrupt}
        <div class="hint" aria-live="polite">
          {#if problem}
            <span class="error">{$t('encounter.' + problem)}</span>
          {:else if placing}
            <span>{format($t('encounter.place'), { name: selected.name })}
              {#if side(selected) > 1} · {side(selected)} × {side(selected)} {$t('encounter.corner')}{/if}</span>
          {:else if route}
            <b>{cellName(state.grid, destination)} · {$t('turn.map.cost')} {formatDistance(route.cost, $distanceUnit)}</b>
            <button class="btn" on:click={reset}>{$t('common.cancel')}</button>
            <button class="btn btn-accent" disabled={busy || route.cost > remaining}
              on:click={() => apply('move', { id: active.id, cell: destination, from: active.cell })}>
              {route.cost > remaining ? $t('turn.map.far') : $t('turn.map.confirm')}
            </button>
          {:else if active && !active.hp}
            <span>{$t('live.down')}</span>
          {:else if active}
            <span>{format($t('encounter.moveHint'), { name: active.name })}</span>
          {:else}
            <button class="btn btn-accent" on:click={() => dialog = 'add'} disabled={busy}>{$t('encounter.add')}</button>
          {/if}
          {#if correcting}<button class="btn" on:click={reset}>{$t('common.cancel')}</button>{/if}
        </div>
      {/if}
      {#if selected}
        <div class="detail">
          <div class="row">
            <span class="badge {selected.team}">{selected.number}</span>
            <strong>{selected.name}</strong>
            <span>{$t('encounter.' + selected.team)} · {$t('encounter.' + selected.size)}</span>
            <b>{selected.cell == null ? '—' : cellName(state.grid, selected.cell)}</b>
            <b>{$t('encounter.ac')} {defense(selected)}</b>
            <b>{selected.hp}/{selected.maxHp} {$t('encounter.hp')}{selected.temp ? ' +' + selected.temp : ''}</b>
            <span>{formatDistance(speedOf(selected), $distanceUnit)}</span>
          </div>
          <LifeStatus p={selected} round={state.round}/>
          {#if selected.team === 'hero' && (!selected.binding || selected.sheetId)}
            {#key selected.id}
              <SheetSync {sync} participant={selected} owner={'master/' + $session.record.id}
                {participants} {busy} {disconnect} associate={state.finished || state.interrupt ? null : associate} />
            {/key}
          {/if}
          <TableGear {state} actor={selected} ready={!busy}
            submit={data => apply('power', { ...data, id: selected.id, kind: 'grip' })}/>
          <TableCounters {state} participant={selected} ready={!busy}
            spend={(index, amount) => apply('player', { kind: 'use', id: selected.id, index, amount })}/>
          <Defenses p={selected}/>
          {#if !state.finished && !state.interrupt}
            <div class="row">
              <input use:wholePoints aria-label={$t('encounter.amount')} type="number" min="1" max="99999" bind:value={amount} />
              {#if life === 'dead'}
                <button class="btn" disabled={busy || !integer(amount, 1, selected.maxHp)} on:click={revive}>{$t('combat.revive')}</button>
              {:else}
                <DamageSelect bind:value={damageType}/>
                <button class="btn btn-danger" disabled={busy || !integer(amount, 1, 99999)} on:click={() => apply('health', { id: selectedId, amount: -amount, damageType, critical })}>{$t('dice.damage')}</button>
                <button class="btn" disabled={busy || !integer(amount, 1, 99999) || selected.hp >= selected.maxHp || has(selected, 'chill')} on:click={() => apply('health', { id: selectedId, amount })}>{$t('encounter.heal')}</button>
                {#if life === 'dying' || life === 'stable'}
                  <label class="critical"><input type="checkbox" bind:checked={critical}/> {$t('combat.criticalHit')}</label>
                  {#if life === 'dying'}
                    <button class="btn" disabled={busy} on:click={() => apply('stabilize', { id: selectedId })}>{$t('rescue.override')}</button>
                  {/if}
                {/if}
                {#if active?.attacks.length && active.hp > 0 && !incapacitated(active) && eligible(active) && active !== selected && selected.cell != null}
                  <button class="btn btn-accent" on:click={() => dialog = 'attack'} disabled={busy}>{$t('turn.map.attack')} · {active.name}</button>
                {/if}
              {/if}
              <button class="btn" disabled={busy} on:click={() => dialog = 'edit'}>{$t('common.edit')}</button>
              {#if state.round}
                <button class="btn" disabled={busy || !canReact(state, selected)}
                  on:click={() => apply('promptReaction', { id: selectedId })}>
                  {selected.reacted ? $t('responses.spent') : $t('responses.prompt')}
                </button>
              {/if}
              {#if active && selected.cell !== null}
                <button class="btn" disabled={busy || correcting} on:click={() => { reset(); correcting = true }}>{$t('encounter.correct')}</button>
              {/if}
              <button class="btn" disabled={busy} on:click={() => apply('out', { id: selectedId })}>
                {selected.out ? $t('encounter.include') : $t('encounter.exclude')}
              </button>
              <button class="btn" disabled={busy || (active === selected && !participants.some(p => p !== active && eligible(p)))} on:click={remove}>{$t('common.remove')}</button>
            </div>
          {/if}
          {#if selected.notes || selected.attacks.length}
            <details>
              <summary>{$t('encounter.stats')}</summary>
              {#each selected.attacks as attack}
                <div>{attack.name} {formatMod(attack.hit)} · {attack.damage} · {formatDistance(attack.range, $distanceUnit)}
                  {attack.long > attack.range ? ' / ' + formatDistance(attack.long, $distanceUnit) : ''}</div>
              {/each}
              <span>{selected.notes}</span>
            </details>
          {/if}
        </div>
      {/if}
    </div>

    <aside>
      <h2><RuleIcon type="dice" size={21} /> {$t('encounter.order')} <small>{participants.length}</small></h2>
      {#if !state.finished && !state.interrupt}
        <div class="row">
          {#if participants.length}
            <button class="btn btn-accent" disabled={busy} on:click={() => dialog = 'add'}>{$t('encounter.add')}</button>
          {/if}
          {#if !state.round && participants.length}
            <button class="btn" disabled={busy || !canRoll} on:click={() => apply('roll')}>{$t('encounter.roll')}</button>
          {/if}
        </div>
      {/if}
      <div class="list" bind:this={list}>
        {#each participants as p, i (p.id)}
          {@const up = p.initiative != null && participants[i - 1]?.initiative === p.initiative}
          {@const down = p.initiative != null && participants[i + 1]?.initiative === p.initiative}
          <div class="member" class:selected={p === selected} aria-current={p === active && !state.finished}>
            <button class="score" disabled={state.finished || busy || !!state.interrupt} aria-label={$t('dice.initiative') + ' · ' + p.name}
              on:click={() => initiative(p)}>
              <b>{p.initiative ?? '—'}</b><small>{formatMod(p.bonus)}</small>
            </button>
            <button class="pick" aria-pressed={p === selected} on:click={() => select(p, true)}>
              <span class="badge {p.team}">{p.number}</span>
              <span class="identity">
                <strong>{p.name}</strong>
                <LifeStatus {p} compact/>
                {#if $host.online.includes(p.id)}<small class="present">● {$t('live.present')}</small>{/if}
                {#if p.sheetId && ['syncConflict', 'syncFailed', 'syncDetached', 'syncOutdated'].includes($sync[p.binding]?.state)}
                  <small class="error">{$t('live.pausedSync')}</small>
                {/if}
                <small>{p.hp}/{p.maxHp} {$t('encounter.hp')} · {$t('encounter.ac')} {defense(p)} ·
                  {p.cell === null ? $t('encounter.toPlace') : cellName(state.grid, p.cell)}
                  {#if p.out || (p.cell != null && !eligible(p))} · {$t('encounter.skipped')}
                  {:else if state.acted.includes(p.id)} · {$t('encounter.done')}{/if}
                </small>
              </span>
            </button>
            {#if !state.finished && !state.interrupt && (up || down)}
              <div class="tie">
                {#each [-1, 1] as direction}
                  {#if direction < 0 ? up : down}
                    <button class="btn" disabled={busy} aria-label={$t(direction < 0 ? 'encounter.up' : 'encounter.down') + ' · ' + p.name}
                      on:click={() => apply('tie', { id: p.id, direction })}>{direction < 0 ? '↑' : '↓'}</button>
                  {/if}
                {/each}
              </div>
            {/if}
          </div>
        {:else}
          <p>{$t('encounter.emptyRoster')}</p>
        {/each}
      </div>
      {#if !state.finished}
        <small>{state.round ? $t('encounter.hpHint') : $t('encounter.tieHint')}</small>
        {#if state.round}
          <button class="btn btn-danger" disabled={busy || !!state.interrupt} on:click={finish}>{$t('encounter.finish')}</button>
        {/if}
      {/if}
    </aside>
  </div>
</div>

{#if dialog === 'share'}
  <ShareTable {host} {participants} close={() => dialog = ''} />
{:else if dialog === 'recover'}
  <Modal title={$t('returning.ground')} on:close={() => dialog = ''}>
    <form on:submit|preventDefault={async () => { if (await apply('finish', { recover })) dialog = '' }}>
      <p>{$t('returning.recover')}</p>
      {#each state.ground as item}
        <label class="critical"><input type="checkbox" value={item.id} bind:group={recover}/>
          {cellName(state.grid, item.cell)} · {item.name} · {participants.find(p => p.id === item.owner)?.name}
        </label>
      {/each}
      <button class="btn btn-accent" disabled={busy}>{$t('encounter.finish')}</button>
    </form>
  </Modal>
{:else if dialog === 'add' || dialog === 'edit'}
  <CreatureForm initial={dialog === 'edit' ? selected : null} round={state.round} ground={state.ground} {participants} {catalog} {busy} submit={showForm} close={() => dialog = ''} />
{:else if dialog === 'initiative'}
  <Modal title={$t('dice.initiative') + ' · ' + selected.name} on:close={() => dialog = ''}>
    <form on:submit|preventDefault={() => submitInitiative(false)}>
      <label>{$t('encounter.total')}<input type="number" min="-999" max="999" required bind:value={total}/></label>
      <small>{selected.roll.join(' / ') || '1d20'} {formatMod(selected.bonus)} · {$t('dice.' + initiativeMode(selected))}</small>
      {#if group > 1}<p>{$t('encounter.groupHint')}</p>{/if}
      <div class="row">
        {#if !state.round}
          <button class="btn" type="button" disabled={busy} on:click={() => submitInitiative(true)}>{$t('encounter.rollOne')}</button>
        {/if}
        <button class="btn btn-accent" disabled={busy || !integer(total, -999, 999)}>{$t('common.confirm')}</button>
      </div>
    </form>
  </Modal>
{:else if dialog === 'attack'}
  <EncounterAttack {state} target={selected} {apply} {busy} close={() => dialog = ''} />
{/if}

<style>
  .table { height: 100dvh; min-height: 640px; padding: max(12px, env(safe-area-inset-top)) 14px max(14px, env(safe-area-inset-bottom));
    display: flex; flex-direction: column; gap: 10px; font-size: 14px; }
  header, .turn, .row, h2, .hint { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  h1, h2 { margin: 0; font-size: 19px; }
  h1 { flex: 1; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .turn { padding: 10px 14px; border-radius: var(--radius); background: linear-gradient(110deg, #211844, #41306e); color: white; gap: 12px; }
  .turn strong { color: #ffde9e; font: bold 20px Georgia, serif; }
  .actor { border: none; background: transparent; color: white; font: 700 16px var(--font-body); cursor: pointer; overflow-wrap: anywhere; }
  .turn .btn { margin-left: auto; }
  .table .btn { font-size: 13px; letter-spacing: normal; padding: 6px 10px; }
  .table button.live, .identity .present { color: var(--success); border-color: var(--success); }
  button:disabled { opacity: .55; cursor: default; }
  .workspace { display: grid; flex: 1; min-height: 0; grid-template-columns: minmax(0, 1fr) 354px; grid-template-rows: minmax(0, 1fr); gap: 12px; }
  .stage, aside { display: flex; flex-direction: column; min-width: 0; gap: 8px; }
  .stage { overflow-y: auto; }
  .stage :global(.board) { min-height: 255px; }
  aside, .detail { background: var(--surface); padding: 12px; border-radius: var(--radius); border: 1px solid var(--border); }
  aside { gap: 12px; overflow-y: auto; }
  aside .row .btn { flex: auto; padding-inline: 5px; }
  .detail { display: grid; gap: 10px; overflow-wrap: anywhere; }
  .detail input { width: 72px; }
  .critical { display: flex; align-items: center; font-size: 13px; }
  .critical input { width: 18px; height: 18px; }
  details { line-height: 1.5; }
  details span { white-space: pre-line; }
  summary { cursor: pointer; font-weight: 600; }
  .hint { min-height: 40px; padding: 0 4px; overflow-wrap: anywhere; }
  .hint span, .hint b { flex: auto; }
  .error { color: var(--danger); }
  .list { overflow-y: auto; display: flex; flex-direction: column; gap: 7px; flex: 1; min-height: 104px; }
  .member { display: flex; align-items: stretch; background: var(--surface-2); border-radius: var(--radius);
    border: 1px solid var(--border); flex-shrink: 0; }
  .member.selected { border-color: var(--accent); background: var(--selected-bg); }
  .member[aria-current=true] { box-shadow: inset 4px 0 #e1ad46; }
  .member button { border: none; background: transparent; color: var(--text); cursor: pointer; }
  .member button:focus-visible { outline-offset: -3px; }
  .member button:hover:enabled { color: var(--accent); }
  .score { min-width: 48px; display: grid; justify-items: center; align-content: center; font-size: 18px; }
  .score small { font-size: 11px; }
  button.pick { padding: 9px 5px; text-align: left; min-width: 0; flex: 1; display: flex; gap: 8px; align-items: center; font: inherit; }
  .badge { display: inline-grid; place-items: center; font-weight: 700; min-width: 28px; height: 28px; color: white; background: #3853a0; border-radius: 50%; }
  .monster { background: #9c333d; border-radius: 7px; }
  .ally { background: #176951; }
  .identity { display: grid; gap: 3px; min-width: 0; overflow-wrap: anywhere; }
  small, p { font-size: 13px; line-height: 1.45; color: var(--text-muted); }
  .tie { display: flex; align-items: center; }
  .tie .btn { min-width: 34px; font-size: 19px; padding: 4px; }
  form, label { display: grid; gap: 10px; }
  @media (max-width: 860px) {
    .table { height: auto; padding-inline: 8px; gap: 7px; }
    .workspace { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto; }
    header small { display: none; }
    header h1 { order: -1; flex-basis: 100%; }
    header .btn { flex: auto; }
    .turn { gap: 6px; padding: 8px 10px; }
    .turn strong { font-size: 17px; }
    .stage :global(.board) { flex: none; height: clamp(310px, 45dvh, 550px); }
    .hint { font-size: 13px; }
    .detail { padding: 9px; }
    .detail .row { gap: 6px; }
    .detail .btn { flex: auto; }
    .list { overflow: visible; }
  }
</style>
