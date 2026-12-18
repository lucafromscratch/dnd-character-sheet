<script>
  import { createEventDispatcher } from 'svelte'
  import { t } from '../../i18n/index.js'

  export let weapon = false
  const dispatch = createEventDispatcher()
</script>

<div class="add-actions">
  <button type="button" class="btn btn-accent" on:click={() => dispatch('manual')}>{$t('spells.fromManual')}</button>
  <button type="button" class="btn" on:click={() => dispatch('custom')}>{$t('spells.custom')}</button>
  {#if weapon}
    <button type="button" class="btn" on:click={() => dispatch('weapon')}>{$t('custom.newWeapon')}</button>
  {/if}
</div>

<style>
  .add-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
  .add-actions .btn { min-height: 44px; padding: 6px 14px; font-size: 13px; }
</style>
