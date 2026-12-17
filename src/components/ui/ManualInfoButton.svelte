<script>
  import { t, format } from '../../i18n/index.js'
  import { manualPreview } from './manual.js'

  export let reference
  export let name

  function show(event) {
    const anchor = event.currentTarget
    anchor.focus({ preventScroll: true })
    manualPreview.set({ reference, anchor, name })
  }
</script>

<button type="button" class="manual-info" aria-haspopup="dialog"
  aria-label={format($t('common.infoAbout'), { name })} on:click|stopPropagation={show}>
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-9v.5" />
  </svg>
</button>

<style>
  .manual-info {
    display: grid; flex: 0 0 44px; place-items: center; min-width: 44px; min-height: 44px; padding: 0;
    border: 0; border-radius: var(--radius); background: var(--selected-bg); color: color-mix(in srgb, var(--accent) 80%, var(--text));
    cursor: pointer; transition: background-color .15s ease;
  }
  .manual-info:hover { background: color-mix(in srgb, var(--accent) 20%, var(--surface)); }
  .manual-info:focus-visible { outline: 2px solid var(--accent); outline-offset: -3px; }
</style>
