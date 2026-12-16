<script>
  import { createEventDispatcher } from 'svelte'
  import { t, format } from '../../i18n/index.js'
  import ManualInfoButton from '../ui/ManualInfoButton.svelte'

  // Scelta singola a tessere: ogni opzione è un pulsante grande, adatto al tocco.
  export let options = [] // { value, label, hint?, disabled? }
  export let value = ''
  export let label = ''
  export let compact = false

  const dispatch = createEventDispatcher()
</script>

<div class="choice" class:compact role="radiogroup" aria-label={label}>
  {#each options as option (option.value)}
    <div class="choice-option">
      <button
        type="button" role="radio" class="pick tile" class:selected={value === option.value} class:hasManual={Boolean(option.reference)}
        aria-checked={value === option.value} disabled={option.disabled}
        on:click={() => dispatch('change', option.value)}
      >
        <span class="tile-label">{option.label}</span>
      </button>
      {#if option.reference}
        <ManualInfoButton reference={option.reference} label={format($t('wizard.consultManualEntry'), { name: option.label })}
          on:manualLookup={(event) => dispatch('manualLookup', event.detail)} />
      {/if}
    </div>
  {/each}
</div>

<style>
  .choice { display: grid; grid-template-columns: repeat(auto-fill, minmax(148px, 1fr)); gap: 8px; }
  .choice.compact { grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); }
  .choice-option { position: relative; min-width: 0; }
  .tile { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; width: 100%; min-height: 52px; padding: 8px 12px; }
  .tile.hasManual { padding-right: 36px; }
  .choice-option :global(.manual-info) { position: absolute; top: 50%; right: 4px; transform: translateY(-50%); }
  .tile-label { font-weight: 600; font-size: 14px; line-height: 1.25; }
</style>
