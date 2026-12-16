<script>
  import { createEventDispatcher } from 'svelte'

  export let reference
  export let label = ''

  const dispatch = createEventDispatcher()
</script>

<button type="button" class="manual-info" aria-label={label} title={label} on:click={() => dispatch('manualLookup', reference)}>i</button>

<style>
  .manual-info {
    display: grid; box-sizing: border-box; flex: none; place-items: center;
    width: 28px; min-width: 28px; height: 28px; min-height: 28px; padding: 0;
    border: 0; border-radius: 50%; background: transparent;
    color: var(--text-muted); font: 700 12px/1 var(--font-body); cursor: pointer;
    transition: color .15s ease;
  }
  .manual-info:hover { color: var(--accent); text-decoration: underline; text-underline-offset: 2px; }
  .manual-info:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
</style>
