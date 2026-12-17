<script>
  import { createEventDispatcher } from 'svelte'

  export let value = 1
  export let min = 1
  export let max = 20
  export let label = ''

  const dispatch = createEventDispatcher()
  const set = (n) => dispatch('change', Math.min(max, Math.max(min, Number.isFinite(n) ? Math.round(n) : min)))
</script>

<div class="stepper" role="group" aria-label={label}>
  <button type="button" class="btn" aria-label="−" disabled={value <= min} on:click={() => set(value - 1)}>−</button>
  <input class="field" type="number" inputmode="numeric" {min} {max} {value} aria-label={label} on:change={(e) => set(e.currentTarget.valueAsNumber)} />
  <button type="button" class="btn" aria-label="+" disabled={value >= max} on:click={() => set(value + 1)}>+</button>
</div>

<style>
  .stepper { display: inline-grid; grid-template-columns: 48px 72px 48px; gap: 6px; align-items: stretch; }
  .stepper .btn { min-height: 48px; font-size: 22px; padding: 0; }
  .stepper input { min-height: 48px; text-align: center; font-size: 18px; font-weight: 700; -moz-appearance: textfield; appearance: textfield; }
  .stepper input::-webkit-inner-spin-button, .stepper input::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
</style>
