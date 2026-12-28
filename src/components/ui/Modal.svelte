<script>
  import CloseButton from './CloseButton.svelte'
  import { createEventDispatcher } from 'svelte'
  import { dialogFocus } from './dialogFocus.js'
  import { t } from '../../i18n/index.js'

  export let title = ''
  export let overlayLevel = 1000
  export let wide = false
  export let catalog = false
  export let stale = false
  const dispatch = createEventDispatcher()
  const close = () => dispatch('close')
</script>

<div class="modal-backdrop" style:z-index={overlayLevel} role="presentation" on:click={(event) => event.target === event.currentTarget && close()}>
  <div class="modal-box" class:wide class:catalog use:dialogFocus={close} role="dialog" aria-modal="true" aria-label={title}>
    <div class="modal-head">
      <h2 class="font-heading modal-title">{title}</h2>
      <CloseButton on:click={close} />
    </div>
    {#if stale}
      <p role="alert">{$t('archive.staleAction')}</p>
      <button type="button" class="btn" on:click={close}>{$t('common.close')}</button>
    {:else}
      <slot />
    {/if}
  </div>
</div>

<style>
  .modal-box { min-width: 0; overflow-wrap: anywhere; overscroll-behavior: contain; }
  .modal-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
  .modal-title { margin: 0; font-size: 16px; }
  .modal-box.catalog { height: min(840px, 90dvh); display: flex; flex-direction: column; }
  .modal-box.catalog::before { display: none; }
  @media (max-width: 699px) {
    .modal-box.catalog { height: 100dvh; max-height: 100dvh; border-radius: 0; }
  }
  @media (min-width: 700px) {
    .modal-box.wide { max-width: 880px; padding: 24px; }
    .wide .modal-title { font-size: 20px; }
  }
</style>
