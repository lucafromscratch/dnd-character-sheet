<script>
  import { t } from '../../i18n/index.js'
  import { handSides } from '../../lib/combatHands.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { formatDistance } from '../../lib/distance.js'
  import RuleIcon from '../ui/RuleIcon.svelte'

  export let view
  export let turn
  export let select

  $: changes = view.options.filter(o => o.operation)
  $: choices = changes.filter(o => !o.side)
  $: weaponChange = changes.find(o => !o.handItem?.shield && o.reason !== 'handsFull')
  const cost = (o, tr) => o.reason === 'spent' ? tr('turn.hands.spent')
    : o.reason ? tr('turn.reasons.' + o.reason) : tr('turn.pickupTiming.' + o.timing)

  function choose(event, side) {
    const option = choices.find(o => o.id === event.target.value)
    event.target.value = ''
    if (option) select(option, '', side)
  }
</script>

<section class="grip" aria-label={$t('turn.hands.title')}>
  <div class="slots">
    {#each handSides as side}
      {@const title = $t('turn.hands.' + side)}
      {@const row = view.equipment.find(item => item.sides.includes(side))}
      <div class="slot" class:occupied={!!row}>
        <h3>{title}</h3>
        {#if row}
          <strong><RuleIcon type={row.icon || 'shield'} size={18} /> {row.item.name || $t('common.unnamed')}</strong>
          {#if row.shield && turn}<small>{$t('turn.hands.shield')}</small>
          {:else if row.blocked}<small>{$t('turn.reasons.' + row.blocked)}</small>
          {:else if row.twoHands}<small>{$t('turn.hands.support')}</small>{/if}
          <div class="controls">
            {#each changes.filter(o => o.side === side) as o}
              {@const action = $t(row.shield ? 'turn.hands.doff' : 'turn.names.' + o.operation)}
              <button type="button" class="btn keep-label" disabled={!!o.reason}
                aria-label={action + ' · ' + row.item.name + ' · ' + title} title={cost(o, $t)}
                on:click={() => select(o)}>{action}</button>
            {/each}
          </div>
        {:else}
          <strong>{$t('turn.hands.free')}</strong>
          <select aria-label={$t('turn.hands.choose') + ' · ' + title} disabled={!choices.some(o => !o.reason)}
            on:change={e => choose(e, side)}>
            <option value="">{$t('turn.hands.choose')}</option>
            {#each ['pickup', 'draw'] as operation}
              {@const rows = choices.filter(o => o.operation === operation)}
              {#if rows.length}
                <optgroup label={$t('turn.names.' + operation)}>
                  {#each rows as o (o.id)}
                    {@const qty = o.pickup ? o.pickup.used : (o.handItem.item.qty ?? 1) - o.handItem.sides.length}
                    <option value={o.id} disabled={!!o.reason}>
                      {o.name || $t('common.unnamed')} ×{qty}
                      {#if o.pickup} · {formatDistance(o.pickup.location.distance, $distanceUnit)}
                        {o.pickup.location.direction ? $t('turn.ground.' + o.pickup.location.direction) : ''}{/if}
                      {turn ? ' · ' + cost(o, $t) : ''}
                    </option>
                  {/each}
                </optgroup>
              {/if}
            {/each}
          </select>
        {/if}
      </div>
    {/each}
  </div>
  {#if turn && !turn.waiting && weaponChange}
    <p>{$t('turn.hands.change')} · {cost(weaponChange, $t)}</p>
  {/if}
</section>

<style>
  .grip { margin: 12px 0; }
  .slots { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .slot { display: flex; flex-direction: column; padding: 10px; gap: 6px; border: 1px dashed var(--border); border-radius: var(--radius); }
  .occupied { background: var(--surface-2); border-style: solid; }
  h3, p, small { margin: 0; font: 500 12px/1.45 var(--font-body); color: var(--text-muted); }
  h3 { font-weight: 650; }
  strong { display: flex; align-items: center; gap: 6px; font-size: 15px; color: var(--ink); }
  strong :global(svg) { flex-shrink: 0; }
  p { margin-top: 6px; }
  .controls { display: flex; flex-wrap: wrap; gap: 5px; margin-top: auto; }
  select, .btn { flex: auto; min-width: 0; min-height: 44px; padding: 6px 8px; font-size: 13px; letter-spacing: normal; }
  select { width: 100%; margin-top: auto; flex: none; text-overflow: ellipsis; }
  button:disabled, select:disabled { opacity: .7; cursor: default; }
  @container (max-width: 395px) {
    .slot { padding: 7px; }
    .btn { width: 100%; padding-inline: 3px; }
    strong { font-size: 14px; }
  }
</style>
