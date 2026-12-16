<script>
  import { t } from '../../i18n/index.js'

  // Unico pulsante di chiusura per modali, selettori e popup.
  export let label = ''
</script>

<button type="button" class="btn close-button" aria-label={label || $t('common.close')} on:click on:keydown>
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
</button>

<style>
  .close-button { display: inline-grid; place-items: center; box-sizing: border-box; flex: 0 0 44px; width: 44px; min-width: 44px; height: 44px; padding: 0; }
</style>
