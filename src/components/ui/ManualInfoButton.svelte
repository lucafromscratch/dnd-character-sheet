<script>
  import { t, format } from '../../i18n/index.js'
  import { openManual, manualCatalog, manualPage } from './manual.js'
  import RuleIcon from './RuleIcon.svelte'
  import { customLibrary } from '../../stores/customLibrary.js'

  export let reference
  export let name
  export let link = false
  $: label = format($t('reference.openEntry'), { name })
</script>

{#if reference && manualPage(manualCatalog($t, $customLibrary).index, reference)}
<button type="button" class="manual-info" class:link aria-haspopup="dialog" aria-label={link ? $t('reference.readRule') + ' · ' + name : label} title={label}
  on:click|stopPropagation={event => openManual(reference, event.currentTarget)}>
  <RuleIcon size={link ? 16 : 20} />
  {#if link}<span>{$t('reference.readRule')}</span>{/if}
</button>
{/if}

<style>
  .manual-info { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 44px; min-width: 44px; min-height: 44px; padding: 0; border: 0; border-radius: var(--radius); background: var(--selected-bg); color: color-mix(in srgb, var(--accent) 78%, var(--text)); cursor: pointer; }
  .manual-info:hover { background: color-mix(in srgb, var(--accent) 20%, var(--surface)); }
  .manual-info:focus-visible { outline: 2px solid var(--accent); outline-offset: -3px; }
  .manual-info.link { flex: none; gap: 7px; background: transparent; font: 600 13px var(--font-body); text-align: left; }
  .link:hover span { text-decoration: underline; }
</style>
