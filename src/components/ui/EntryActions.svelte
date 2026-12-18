<script>
  import { createEventDispatcher } from 'svelte'
  import { t } from '../../i18n/index.js'
  import RemoveButton from './RemoveButton.svelte'
  import Modal from './Modal.svelte'

  export let official
  export let name
  export let removable = true
  const dispatch = createEventDispatcher()
  let removing = false
  $: action = official ? $t('sheet.copy') : $t('common.edit')
</script>

<div class="entry-actions">
  <button type="button" class="btn btn-compact edit-entry" aria-haspopup="dialog"
    aria-label={action + ' · ' + name} on:click={() => dispatch(official ? 'copy' : 'edit')}>
    {#if official}
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <rect x="8" y="8" width="13" height="13" rx="2"/><path d="M4 16H3V3h13v1"/>
      </svg>
    {/if}
    {action}
  </button>
  {#if removable}
    <RemoveButton label={$t('sheet.remove') + ' · ' + name} on:click={() => removing = true} />
  {/if}
</div>

{#if removing}
  <Modal title={$t('sheet.remove')} on:close={() => removing = false}>
    <p>{name}</p>
    <div class="entry-actions">
      <button type="button" class="btn" on:click={() => removing = false}>{$t('common.cancel')}</button>
      <button type="button" class="btn btn-danger" on:click={() => { removing = false; dispatch('remove') }}>{$t('common.remove')}</button>
    </div>
  </Modal>
{/if}

<style>
  .entry-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .edit-entry { display: inline-flex; gap: 6px; justify-content: center; align-items: center; min-height: 40px; font-size: 13px; white-space: normal; }
  svg { flex: none; }
</style>
