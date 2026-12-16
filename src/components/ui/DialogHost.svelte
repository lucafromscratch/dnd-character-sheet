<script>
  import { t } from '../../i18n/index.js'
  import { dialogState, resolveDialog } from '../../stores/dialog.js'
  import Modal from './Modal.svelte'
</script>

{#if $dialogState}
  {@const d = $dialogState}
  <Modal title={d.kind === 'confirm' ? $t('common.confirm') : $t('common.notice')} on:close={() => resolveDialog(false)}>
    <p class="dialog-message">{d.message}</p>
    <div class="dialog-actions">
      {#if d.kind === 'confirm'}
        <!-- svelte-ignore a11y-autofocus -->
        <button type="button" class="btn" autofocus on:click={() => resolveDialog(false)}>{$t('common.cancel')}</button>
        <button type="button" class="btn {d.danger ? 'btn-danger' : 'btn-accent'}" on:click={() => resolveDialog(true)}>{d.confirmLabel || (d.danger ? $t('common.delete') : $t('common.confirm'))}</button>
      {:else}
        <!-- svelte-ignore a11y-autofocus -->
        <button type="button" class="btn btn-accent" autofocus on:click={() => resolveDialog(true)}>{$t('common.done')}</button>
      {/if}
    </div>
  </Modal>
{/if}

<style>
  .dialog-message { margin: 0 0 18px; font-size: 15px; line-height: 1.5; white-space: pre-line; overflow-wrap: anywhere; }
  .dialog-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
  .dialog-actions .btn { min-height: 44px; padding: 6px 16px; }
</style>
