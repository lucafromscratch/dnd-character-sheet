<script>
  import { t } from '../../i18n/index.js'
  import { customLibrary } from '../../stores/customLibrary.js'
  import { customModel } from '../../lib/customContent.js'
  import { customSource } from '../../lib/data/sourceIndex.js'
  import SourceBadges from './SourceBadges.svelte'

  export let entry
</script>

{#if entry.customRef}
  <SourceBadges sources={[customSource]} />
  {#if !customModel($customLibrary, entry.customRef)}
    <small>{$t('custom.missingLabel')}</small>
  {:else if entry.customOverrides?.length}
    <small>{$t('custom.edited')}</small>
  {/if}
{:else}
  <small>{$t('sheet.custom')}</small>
{/if}

<style>
  small { font: 400 12px var(--font-body); color: var(--text-muted); margin-inline-start: 4px; }
</style>
