<script>
  import { t } from '../../i18n/index.js'
  import { books } from '../../lib/dataAccess.js'
  import { customSource } from '../../lib/data/sourceIndex.js'
  export let source
  export let custom = false
  $: options = custom ? [...books, customSource] : books
</script>

{#if options.length > 1}
  <select bind:value={source} aria-label={$t('custom.source')}>
    <option value="">{$t('custom.allSources')}</option>
    {#each options as book}
      <option value={book.id}>{book.name}</option>
    {/each}
  </select>
{/if}

<style>
  select { min-width: 0; width: 100%; min-height: 44px; font-size: 15px; }
</style>
