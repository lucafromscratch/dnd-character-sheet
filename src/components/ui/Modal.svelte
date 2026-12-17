<script>
  import CloseButton from './CloseButton.svelte'
  import { createEventDispatcher } from 'svelte'
  import { dialogFocus } from './dialogFocus.js'

  export let title = ''
  export let overlayLevel = 1000
  export let wide = false
  const dispatch = createEventDispatcher()
  const close = () => dispatch('close')
</script>

<div class="modal-backdrop" style:z-index={overlayLevel} role="presentation" on:click={(event) => event.target === event.currentTarget && close()}>
  <div class="modal-box" class:wide use:dialogFocus={close} role="dialog" aria-modal="true" aria-label={title}>
    <div class="modal-head">
      <h2 class="font-heading modal-title">{title}</h2>
      <CloseButton on:click={close} />
    </div>
    <slot />
  </div>
</div>

<style>
  .modal-box { min-width: 0; overflow-wrap: anywhere; overscroll-behavior: contain; }
  .modal-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
  .modal-title { margin: 0; font-size: 16px; }
  @media (min-width: 700px) {
    .modal-box.wide { max-width: 880px; padding: 24px; }
    .wide .modal-title { font-size: 20px; }
  }
</style>
