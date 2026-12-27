<script>
  import { t } from '../../i18n/index.js'
  import { askConfirm } from '../../stores/dialog.js'

  export let sync
  export let participant
  export let owner
  $: status = $sync[participant.binding]
  $: outdated = status?.state === 'syncOutdated'
  $: error = outdated || status && ['syncConflict', 'syncFailed'].includes(status.state)

  async function unlink() {
    const binding = participant.binding
    if (await askConfirm($t('live.unlinkConfirm'), { confirmLabel: $t('live.unlink') })) sync.disconnect(binding)
  }
</script>

{#if status}
  <div class="sync" class:error>
    <span role={error ? 'alert' : 'status'}>{$t('live.' + status.state)}{status.name ? ' · ' + status.name : ''}</span>
    {#if !outdated && status.state !== 'syncing'}
      {#if error}<button class="btn" on:click={() => sync.sync(owner, participant, true)}>{$t('common.retry')}</button>{/if}
      <button class="btn" on:click={unlink}>{$t('live.unlink')}</button>
    {/if}
  </div>
{/if}

<style>
  .sync { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; font-size: 13px; color: var(--success); }
  span { flex: 1 1 120px; overflow-wrap: anywhere; }
  .error { color: var(--danger); }
  .btn { font-size: 12px; min-height: 34px; padding: 5px 8px; letter-spacing: normal; }
</style>
