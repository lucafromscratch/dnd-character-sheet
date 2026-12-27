<script>
  import TableArmor from './TableArmor.svelte'
  import { t } from '../../i18n/index.js'
  import { handSides } from '../../lib/combatHands.js'
  import { carried, held, freeHands } from '../../lib/tableGear.js'
  import { gripCost } from '../../lib/tableHands.js'
  import { inReach } from '../../lib/tableExchange.js'
  import { incapacitated, pawn } from '../../lib/tableEffects.js'
  import { reach } from '../../lib/tableMagic.js'
  import { cellName } from '../../lib/battleGrid.js'

  export let state
  export let actor
  export let ready
  export let submit
  export let ground = false
  $: can = actor && !state.finished && !state.interrupt && !actor.out &&
    (!state.round || (state.activeId === actor.id && actor.hp > 0 && !incapacitated(actor)))
  const timing = (cost, tr) => tr(cost ? 'turn.pickupTiming.' + cost : 'turn.hands.spent')
</script>

{#if ground && state.ground?.length}
  <section class="floor">
    <strong>{$t('returning.ground')} · {state.ground.length}</strong>
    {#each state.ground as item (item.id)}
      {@const owner = pawn(state, item.owner)}
      {@const mine = actor === owner}
      {@const near = can && reach(state, actor, item.cell, 5)}
      {@const cost = can && gripCost(state, actor, item.weapon)}
      {@const packCost = can && gripCost(state, actor, false)}
      <div class="line">
        <b>{cellName(state.grid, item.cell)} · {item.name}</b>
        <span>{owner?.name}</span>
        {#if near && owner}
          {#each freeHands(actor) as side}
            <button class="btn" disabled={!ready || !cost} on:click={() => submit({ operation: 'pickup', object: item.id, side })}>
              {$t('turn.names.pickup')} · {$t('turn.hands.' + side)} · {timing(cost, $t)}
            </button>
          {:else}
            <small>{$t('trade.needHand')}</small>
          {/each}
          {#if !mine}
            <button class="btn" disabled={!ready || !packCost || !freeHands(actor).length}
              on:click={() => submit({ operation: 'keep', object: item.id })}>
              {$t('trade.keep')} · {timing(packCost, $t)}
            </button>
          {/if}
          {#if mine || (!owner.out && inReach(state, actor, owner))}
            <button class="btn" disabled={!ready || !packCost || !freeHands(actor).length}
              on:click={() => submit({ operation: 'return', object: item.id })}>
              {$t(mine ? 'returning.pack' : 'returning.give')} · {timing(packCost, $t)}
            </button>
          {/if}
        {:else if can}
          <small>{$t('returning.approach')}</small>
        {/if}
      </div>
    {/each}
  </section>
{:else if !ground && actor?.load?.length}
  <details class="hands">
    <summary>{$t('returning.hands')}</summary>
    {#each handSides as side}
      {@const slot = actor.grip[side]}
      {@const item = actor.load[slot]}
      <div class="line">
        <b>{$t('turn.hands.' + side)}</b>
        <span>{item?.name ?? $t('turn.hands.free')}</span>
        {#if can && item && item.kind !== 'shield'}
          {@const cost = gripCost(state, actor, item.kind === 'weapon')}
          <button class="btn" disabled={!ready || !cost} on:click={() => submit({ operation: 'stow', side, slot })}>
            {$t('turn.names.stow')} · {timing(cost, $t)}
          </button>
          {#if state.round}
            <button class="btn" disabled={!ready || !cost} on:click={() => submit({ operation: 'drop', side, slot })}>
              {$t('turn.names.drop')} · {timing(cost, $t)}
            </button>
          {/if}
        {:else if can && !item}
          {#each actor.load as choice, i}
            {#if !['shield', 'armor', 'ammo'].includes(choice.kind) && carried(actor, i) > held(actor, i).length}
              {@const cost = gripCost(state, actor, choice.kind === 'weapon')}
              <button class="btn" disabled={!ready || !cost} on:click={() => submit({ operation: 'draw', side, slot: i })}>
                {$t('turn.names.draw')} · {choice.name} · {timing(cost, $t)}
              </button>
            {/if}
          {/each}
        {/if}
      </div>
    {/each}
  </details>
  <TableArmor {state} {actor} {can} {ready} {submit}/>
{/if}

<style>
  .floor, .hands { font-size: 13px; overflow-wrap: anywhere; }
  .floor { background: var(--surface); padding: 9px 12px; border-radius: var(--radius); flex: none;
    border: 1px solid var(--border); max-height: 165px; overflow: auto; }
  summary { font-weight: bold; cursor: pointer; font-size: 14px; padding-block: 6px; }
  .line { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 8px; padding: 7px 0; border-top: 1px solid var(--border); }
  small { font-size: 12px; color: var(--text-muted); }
  .btn { font-size: 13px; letter-spacing: normal; padding: 6px 9px; white-space: normal; }
  button:disabled { opacity: .5; }
</style>
