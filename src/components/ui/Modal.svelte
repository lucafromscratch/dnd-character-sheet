<script>
  import CloseButton from './CloseButton.svelte'
  import { createEventDispatcher, onMount } from 'svelte'
  import { t } from '../../i18n/index.js'
  export let title = ''
  export let overlayLevel = 1000

  const dispatch = createEventDispatcher()

  // Con il modale aperto la pagina sotto non deve scorrere.
  onMount(() => {
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previous }
  })
  const close = () => dispatch('close')

  const onBackdropClick = (e) => {
    if (e.target === e.currentTarget) close()
  }
  let backdrop
  // Con più modali impilate, Esc chiude solo quella in cima.
  const isTopmost = () => [...document.querySelectorAll('.modal-backdrop')].pop() === backdrop
  const onKeydown = (e) => {
    if (e.key === 'Escape' && isTopmost()) close()
  }
</script>

<svelte:window on:keydown={onKeydown} />

<div class="modal-backdrop" style:z-index={overlayLevel} role="presentation" tabindex="-1" bind:this={backdrop} on:click={onBackdropClick} on:keydown={onKeydown}>
  <div class="modal-box" role="dialog" aria-modal="true" aria-label={title}>
    <div class="modal-head">
      <h2 class="font-heading modal-title">{title}</h2>
      <CloseButton on:click={close} />
    </div>
    <slot />
  </div>
</div>

<style>
  .modal-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; }
  .modal-title { margin: 0; font-size: 16px; }
</style>
