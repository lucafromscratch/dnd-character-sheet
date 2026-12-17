<script>
  import { t } from '../../i18n/index.js'

  export let title
  export let description = ''
</script>

<details>
  <summary>{title}<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></summary>
  <p>{description || $t('common.noDescription')}</p>
</details>

<style>
  details { width: 100%; }
  summary { display: flex; justify-content: space-between; align-items: center; gap: 8px; min-height: 44px; list-style: none; cursor: pointer; font: 600 14px/1.35 var(--font-body); }
  summary::-webkit-details-marker { display: none; }
  summary:hover, details[open] summary { color: var(--accent); }
  svg { flex: none; fill: none; stroke: currentColor; stroke-width: 2; }
  details[open] svg { transform: rotate(180deg); }
  p { margin: 0 0 10px; white-space: pre-line; font: 400 14px/1.5 var(--font-body); }
</style>
