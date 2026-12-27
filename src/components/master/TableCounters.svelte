<script>
  import { wholePoints } from '../ui/wholePoints.js'
  import { t, format } from '../../i18n/index.js'
  import { askConfirm } from '../../stores/dialog.js'
  import { availableCounter } from '../../lib/tableCounters.js'
  import { has } from '../../lib/tableEffects.js'

  export let state
  export let participant
  export let ready
  export let spend
  let points = 1

  async function use(counter, index) {
    const amount = counter.effect === 'hands' ? points : 1
    const before = state
    const prompt = format($t('live.spendConfirm'), { name: counter.name, amount, remaining: counter.remaining - amount })
    if (await askConfirm(prompt, { danger: false, confirmLabel: $t('live.spend') }) &&
        state === before && ready && availableCounter(state, participant, counter)) {
      spend(index, amount)
      points = 1
    }
  }
</script>

{#if participant.counters?.length}
  {#if participant.lastUse}
    {@const used = participant.lastUse}
    <small role="status">{$t('encounter.round')} {used.round} · {used.name} −{used.amount}
      {used.target ? ' → ' + used.target : ''}
      {used.healed ? ' · +' + used.healed + ' ' + $t('encounter.hp') : ''}</small>
  {/if}
  <details>
    <summary>{$t('live.counters')}</summary>
    {#each ['resource', 'slot', 'item'] as type}
      {#if participant.counters.some(row => row.type === type)}
        <h3>{$t('live.group.' + type)}</h3>
        {#each participant.counters as counter, index}
          {#if counter.type === type}
            <div class="counter">
              <div>
                <strong>{counter.name}</strong> · {counter.remaining}/{counter.total}
                <small>{counter.effect === 'component' ? counter.value + ' ' + $t('inventory.coin.gp') : $t('live.cost.' + counter.cost)}
                  {#if counter.effect === 'potion'} · 2d4 + 2 {$t('encounter.hp')}
                  {:else if counter.effect === 'kit'} · {$t('rescue.kitHint')}
                  {:else if counter.effect === 'wind'} · 1d10 + {counter.level} {$t('encounter.hp')}
                  {:else if counter.effect === 'surge'} · +{participant.attacksPerTurn} {$t('live.extra')}{/if}
                </small>
              </div>
              {#if counter.effect === 'hands'}
                <input use:wholePoints type="number" aria-label={$t('encounter.amount')} min="1" max={counter.remaining} bind:value={points} />
              {/if}
              {#if !['kit', 'component'].includes(counter.effect)}
                <button class="btn" aria-label={$t('live.spend') + ' · ' + counter.name}
                  disabled={!ready || !availableCounter(state, participant, counter) ||
                    (['hands', 'potion', 'wind'].includes(counter.effect) && has(participant, 'chill')) ||
                    (counter.effect === 'hands' && (!Number.isInteger(points) || points < 1 || points > counter.remaining))}
                  on:click={() => use(counter, index)}>
                  {['hands', 'potion'].includes(counter.effect) ? $t('rescue.self') : $t('live.spend')}
                </button>
              {/if}
            </div>
          {/if}
        {/each}
      {/if}
    {/each}
  </details>
{/if}

<style>
  details { font-size: 14px; min-width: 0; }
  summary { cursor: pointer; font-weight: bold; padding-block: 9px; }
  h3 { margin: 8px 0 0; font-size: 13px; color: var(--text-muted); }
  .counter { display: flex; gap: 5px; align-items: center; padding: 8px 0; border-bottom: 1px solid var(--border); }
  .counter div { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  small { display: block; font-size: 13px; color: var(--text-muted); overflow-wrap: anywhere; }
  .btn { font-size: 13px; padding: 6px 10px; letter-spacing: normal; }
  .btn:disabled { opacity: .5; }
  input { width: 58px; }
</style>
