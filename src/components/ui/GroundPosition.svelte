<script>
  import { t, format } from '../../i18n/index.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { distanceToFeet, feetToDistanceNumber, formatDistance } from '../../lib/distance.js'
  import { pickupReach } from '../../lib/combatGround.js'
  import GroundDirection from './GroundDirection.svelte'

  export let feet
  export let direction
  let value = feetToDistanceNumber(feet, $distanceUnit)
  // Round up to a whole foot so 1.6 m never becomes a free pickup.
  $: raw = value == null ? null : distanceToFeet(value, $distanceUnit)
  $: feet = raw != null && raw >= 0 && Number.isSafeInteger(Math.ceil(raw)) ? Math.ceil(raw - 1e-8) : undefined
</script>

<div class="position">
  <label>
    {$t('turn.ground.distance')} ({$distanceUnit})
    <input type="number" inputmode="decimal" min="0" step={$distanceUnit === 'm' ? 0.1 : 1}
      required bind:value={value} />
  </label>
  <GroundDirection bind:direction />
  <div class="quick">
    {#each [5, 10, 20, 30] as n}
      <button class="btn keep-label" type="button" aria-pressed={feet === n}
        on:click={() => value = feetToDistanceNumber(n, $distanceUnit)}>{formatDistance(n, $distanceUnit)}</button>
    {/each}
  </div>
  <small aria-live="polite">
    {#if feet == null}{$t('turn.ground.enterDistance')}
    {:else if feet <= pickupReach}{$t('turn.ground.near')}
    {:else}{format($t('turn.ground.required'), { distance: formatDistance(feet - pickupReach, $distanceUnit) })}{/if}
  </small>
</div>

<style>
  .position { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(150px, 100%), 1fr)); gap: 8px; align-items: end; }
  label { display: grid; gap: 6px; font-size: 13px; }
  input { min-width: 0; min-height: 40px; width: 100%; font-size: 16px; }
  .quick, small { grid-column: 1 / -1; }
  .quick { display: flex; flex-wrap: wrap; gap: 5px; }
  .btn { flex: auto; padding: 6px; min-height: 38px; font-size: 13px; }
  .btn[aria-pressed=true] { color: var(--ink); background: var(--selected-bg); border-color: var(--ink); }
  small { font-size: 13px; color: var(--text-muted); }
</style>
