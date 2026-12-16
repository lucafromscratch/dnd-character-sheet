<script>
  import { t } from '../../i18n/index.js'

  // Pulsante "elimina" per le righe di una lista: stessa forma e dimensione ovunque.
  export let label = ''
</script>

<button type="button" class="btn btn-danger remove-button" aria-label={label || $t('common.delete')} title={label || $t('common.delete')} on:click>
  <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
</button>

<style>
  .remove-button { display: inline-grid; place-items: center; box-sizing: border-box; flex: 0 0 36px; width: 36px; min-width: 36px; height: 36px; min-height: 36px; padding: 0; }
</style>
