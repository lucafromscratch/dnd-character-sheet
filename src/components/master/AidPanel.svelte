<script>
  import { wholePoints } from '../ui/wholePoints.js'
  import { t, format } from '../../i18n/index.js'
  import { askConfirm } from '../../stores/dialog.js'
  import { aidOptions } from '../../lib/tableAid.js'
  import { lifeOf } from '../../lib/tableLife.js'
  import { formatMod } from '../../lib/dndCalc.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { formatDistance } from '../../lib/distance.js'

  export let state
  export let actor
  export let target
  export let ready
  export let submit
  let points = 1
  $: options = aidOptions(state, actor, target)

  async function help(option) {
    const { index, effect } = option
    const amount = effect === 'hands' ? points : 1
    const before = state
    const id = target.id
    if (index >= 0) {
      const prompt = target.name + ' · ' + format($t('live.spendConfirm'),
        { name: option.name, amount, remaining: option.remaining - amount })
      if (!await askConfirm(prompt, { danger: false, confirmLabel: $t('live.spend') })) return
    }
    if (ready && state === before && target?.id === id) submit({ target: id, index, amount })
  }
</script>

{#if options.length}
  <section class="aid">
    <strong>{$t('rescue.aid')} · {target.name}</strong>
    {#each options as option}
      <div>
        {#if option.effect === 'hands'}
          <input use:wholePoints type="number" min="1" max={option.remaining} aria-label={$t('rescue.points')} bind:value={points}/>
        {/if}
        <button class="btn" disabled={!ready || !option.available ||
            option.effect === 'hands' && (!Number.isInteger(points) || points < 1 || points > option.remaining)}
          on:click={() => help(option)}>
          {#if option.index === -1}
            {$t('rescue.medicine')} {formatMod(actor.medicine ?? 0)} · {$t('powers.dc')} 10
          {:else}
            {option.name} · ×{option.remaining}
          {/if}
          <small>{$t('live.cost.' + option.cost)} · {['kit','medicine'].includes(option.effect)
            ? $t('combat.stabilize') : $t('encounter.heal')}</small>
        </button>
      </div>
    {/each}
  </section>
{:else if target && !target.out && lifeOf(target) === 'dying'}
  <small>{format($t('rescue.closer'), { distance: formatDistance(5, $distanceUnit) })}</small>
{/if}

<style>
  .aid, .aid div { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
  .aid { padding: 9px; border: 1px solid var(--border); background: var(--surface); border-radius: var(--radius);
    flex: none; font-size: 14px; overflow-wrap: anywhere; }
  .btn { flex: auto; font-size: 14px; letter-spacing: normal; padding: 7px 10px; white-space: normal; }
  small { display: block; font-size: 12px; font-weight: normal; }
  .btn:disabled { opacity: .55; }
  input { width: 65px; }
</style>
