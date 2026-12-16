<script>
  import { t, format } from '../../i18n/index.js'
  import Modal from './Modal.svelte'
  import DataPackages from './DataPackages.svelte'

  export let status
  export let automaticArmor
  let open = false
  $: packages = [...new Set(status.missing.map(item => item.packageName || item.packageId).filter(Boolean))]
</script>

<aside class="no-print" aria-label={$t('missingContent.title')}>
  <div>
    <div role="status">
      <strong>{$t('missingContent.title')}</strong>
      <p>{packages.length
        ? format($t('missingContent.restore'), { names: packages.join(', ') })
        : $t('missingContent.unknown')}</p>
      {#if status.blockLevelUp}<p>{$t('missingContent.levelUp')}</p>{/if}
      {#if automaticArmor && status.holdArmorClass}<p>{$t('missingContent.armor')}</p>{/if}
    </div>
    <details>
      <summary>{format($t('missingContent.details'), { count: status.missing.length })}</summary>
      <ul>
        {#each status.missing as item}
          <li>{item.name} <small>{item.id}{item.packageId ? ' · ' + item.packageId : ''}</small></li>
        {/each}
      </ul>
    </details>
  </div>
  <button type="button" class="btn" aria-haspopup="dialog" on:click={() => open = true}>
    {$t('dataPackages.title')}
  </button>
</aside>

{#if open}
  <Modal title={$t('appSettings.title')} on:close={() => open = false}>
    <DataPackages />
  </Modal>
{/if}

<style>
  aside {
    display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between;
    gap: 10px; padding: 12px 14px; margin-bottom: 12px; border-radius: var(--radius);
    background: var(--surface-2); border-inline-start: 4px solid var(--accent);
    font-size: 14px; line-height: 1.45; overflow-wrap: anywhere;
  }
  aside > div { flex: 1 1 320px; min-width: 0; }
  p { margin: 3px 0 0; }
  summary { margin-top: 6px; cursor: pointer; font-weight: 600; }
  ul { margin: 4px 0; padding-inline-start: 20px; }
  small { color: var(--text-muted); }
</style>
