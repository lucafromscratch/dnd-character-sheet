<script>
  import { t } from '../../i18n/index.js'
  import { canGive, gifts } from '../../lib/tableExchange.js'
  import { gripCost } from '../../lib/tableHands.js'

  export let state
  export let actor
  export let target
  export let ready
  export let submit
  let selected = 0
  let amount = 1
  $: cost = gripCost(state, actor, false)
  $: rows = gifts(actor)
  $: row = rows[selected]
  $: valid = row && Number.isSafeInteger(amount) && amount >= 1 && amount <= row.max
  function send() {
    if (valid && ready && cost) submit({ operation: 'give', target: target.id, slot: row.slot, side: row.side, amount })
  }
</script>

{#if canGive(state, actor, target) && rows.length}
  <details class="give">
    <summary>{$t('trade.give')} · {target.name}</summary>
    <div>
      <select aria-label={$t('trade.item')} bind:value={selected} on:change={() => amount = 1}>
        {#each rows as choice, i}
          <option value={i}>
            {choice.item.name} · {choice.side ? $t('turn.hands.' + choice.side) : $t('trade.bag')} × {choice.max}
          </option>
        {/each}
      </select>
      {#if row?.max > 1}
        <label>{$t('trade.amount')} <input type="number" min="1" max={row.max} bind:value={amount}/></label>
      {/if}
      <button class="btn btn-accent" disabled={!ready || !valid || !cost} on:click={send}>{$t('trade.offer')}</button>
      <small>{$t(cost ? 'turn.pickupTiming.' + cost : 'turn.hands.spent')}</small>
    </div>
  </details>
{/if}

<style>
  details { background: var(--surface); padding: 8px 12px; border: 1px solid var(--border);
    border-radius: var(--radius); flex: none; font-size: 14px; min-width: 0; }
  summary { cursor: pointer; font-weight: bold; color: var(--accent); overflow-wrap: anywhere; }
  div { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding-top: 8px; }
  select { min-width: 0; max-width: 100%; flex: 1 1 200px; }
  select, input { font-size: 15px; }
  input { width: 75px; }
  small { color: var(--text-muted); }
  .btn { font-size: 13px; padding: 8px 12px; }
</style>
