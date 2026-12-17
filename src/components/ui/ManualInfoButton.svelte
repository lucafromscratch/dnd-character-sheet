<script>
  import { createEventDispatcher } from 'svelte'

  export let reference
  export let label = ''

  const dispatch = createEventDispatcher()
</script>

<button type="button" class="manual-info" aria-label={label} title={label} on:click={() => dispatch('manualLookup', reference)}>
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-9v.5" />
  </svg>
</button>

<style>
  .manual-info {
    display: grid; box-sizing: border-box; flex: none; place-items: center;
    width: 34px; min-width: 34px; height: 34px; min-height: 34px; padding: 0;
    border: 0; border-radius: 50%; background: transparent;
    color: var(--text-muted); font: 700 12px/1 var(--font-body); cursor: pointer;
    transition: color .15s ease;
  }
  .manual-info:hover { color: var(--accent); background: var(--selected-bg); }
  .manual-info:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
</style>
