<script>
  import { t, format } from '../../i18n/index.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { formatDistance } from '../../lib/distance.js'
  import { formatMod } from '../../lib/dndCalc.js'
  import { armorRounds, changeOutfit, isArmor, outfitRating, shieldSlot, wearing } from '../../lib/tableArmor.js'
  import { fullAction } from '../../lib/tableCounters.js'
  import { freeHands, held } from '../../lib/tableGear.js'
  import { defense } from '../../lib/tableEffects.js'

  export let state
  export let actor
  export let can
  export let ready
  export let submit

  $: changing = actor.changing
  $: correction = actor.armorProfile ? actor.ac - outfitRating(actor) : 0
  $: shield = shieldSlot(actor)
  $: free = freeHands(actor)
  $: available = can && !actor.rite && (!state.round || fullAction(state, actor))
  $: equipped = [actor.worn, shield].map(i => actor.load[i]?.name).filter(Boolean).join(' · ')
  $: rows = actor.load.flatMap((item, slot) => item.qty && isArmor(item) ? [{ item, slot }] : [])
</script>

{#if rows.length}
  <details class="outfit">
    <summary>
      {$t('outfit.title')} · {equipped || $t('outfit.none')}
      {#if changing}
        <span>{actor.load[changing.slot].name} · {format($t('outfit.remaining'), { n: changing.remaining })}</span>
      {/if}
    </summary>
    {#if correction}
      <small>{$t('outfit.correction')} {formatMod(correction)}</small>
    {/if}
    {#if changing}
      <div role="status">
        <b>{$t(changing.don ? 'outfit.don' : 'outfit.doff')} · {actor.load[changing.slot].name}</b>
        <progress max={changing.total} value={changing.total - changing.remaining}></progress>
        <small>{$t('outfit.ongoing')}</small>
        <button class="btn" disabled={!can || !ready} on:click={() => submit({ operation: 'cancelArmor' })}>
          {$t('outfit.cancel')}
        </button>
      </div>
    {:else if can && !available}
      <small>{$t('outfit.spent')}</small>
    {/if}
    {#each rows as { item, slot }}
      {@const isShield = item.kind === 'shield'}
      {@const category = item.armor?.category ?? 'shields'}
      {@const don = !wearing(actor, slot)}
      {@const operation = don ? 'don' : 'doff'}
      {@const busy = don && (isShield ? shield : actor.worn) != null}
      {@const sides = !isShield ? [null] : don ? free : held(actor, slot)}
      {@const rounds = armorRounds(item, don)}
      <div>
        <b>{item.name}{item.qty > 1 ? ' × ' + item.qty : ''} · {don ? $t('trade.bag') : $t('outfit.worn')}</b>
        <small>{$t('combat.armor_' + category)} · {isShield ? '+' + (item.armor?.ac.bonus ?? 2) : item.armor.ac.base}
          {$t('encounter.ac')}
          {#if !busy && sides.length}
            · {$t('outfit.after')} {defense(changeOutfit(actor, slot, don, sides[0]))}
          {/if}
        </small>
        {#if actor.armorProfile && !actor.armorProfile.trained.includes(category)}
          <small class="warning">{$t(isShield ? 'outfit.noShield' : 'outfit.noArmor')}</small>
        {/if}
        {#if item.armor?.strengthReq > actor.armorProfile?.str}
          <small class="warning">{format($t('outfit.strength'), { n: item.armor.strengthReq, speed: formatDistance(10, $distanceUnit) })}</small>
        {/if}
        {#if busy}
          <small>{$t('outfit.removeFirst')}</small>
        {:else if !changing && !state.finished}
          <small>{!state.round ? $t('turn.pickupTiming.setup') : isShield ? $t('turn.pickupTiming.shield') :
            format($t('outfit.duration'), { min: rounds / 10, n: rounds })}</small>
          {#each sides as side}
            <button class="btn" disabled={!ready || !available} on:click={() => submit({ operation, slot, side })}>
              {$t('outfit.' + operation)} {item.name}{side ? ' · ' + $t('turn.hands.' + side) : ''}
            </button>
          {:else}
            <small>{$t('outfit.freeHand')}</small>
          {/each}
        {/if}
      </div>
    {/each}
  </details>
{/if}

<style>
  details { font-size: 13px; overflow-wrap: anywhere; min-width: 0; }
  summary { font-weight: bold; cursor: pointer; font-size: 14px; padding-block: 6px; }
  summary span { display: block; color: var(--accent); }
  div { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 8px; padding: 7px 0; border-top: 1px solid var(--border); }
  b, small, progress { flex-basis: 100%; }
  progress { accent-color: var(--accent); height: 8px; }
  small { font-size: 12px; color: var(--text-muted); }
  .warning { color: var(--accent); font-weight: bold; }
  .btn { font-size: 13px; letter-spacing: normal; padding: 6px 9px; white-space: normal; }
  button:disabled { opacity: .5; }
</style>
