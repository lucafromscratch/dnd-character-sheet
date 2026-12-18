<script>
  import { createEventDispatcher, onMount } from 'svelte'
  import { t } from '../../i18n/index.js'
  import { savePortrait } from '../../stores/character.js'
  import { PORTRAIT_SIZE, isPortrait, portraitCrop, renderPortrait, encodePortrait } from '../../lib/portrait.js'
  import Modal from '../ui/Modal.svelte'
  import CharacterAvatar from '../ui/CharacterAvatar.svelte'

  export let portrait
  export let theme

  const dispatch = createEventDispatcher()
  const close = () => dispatch('close')
  let input
  let canvas
  let image
  let busy = false
  let error = ''
  let changed = false
  let zoom = 1
  let x, y, drag

  $: crop = image && portraitCrop(image.naturalWidth, image.naturalHeight, zoom, x, y)
  $: if (canvas && image) renderPortrait(canvas, image, crop)

  function center() {
    x = image.naturalWidth / 2
    y = image.naturalHeight / 2
    zoom = 1
  }

  async function load(url, replacement) {
    error = ''
    busy = true
    try {
      const next = new Image()
      next.src = url
      await next.decode()
      if (!next.naturalWidth || !next.naturalHeight) throw new Error('Empty image')
      image = next
      center()
      changed = replacement
    } catch {
      error = 'portrait.invalid'
    } finally {
      if (replacement) URL.revokeObjectURL(url)
      busy = false
    }
  }

  onMount(() => { if (isPortrait(portrait)) load(portrait, false) })

  function selectFile() {
    const file = input.files[0]
    input.value = ''
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024) {
      error = 'portrait.invalid'
      return
    }
    load(URL.createObjectURL(file), true)
  }

  function startDrag(event) {
    if (!event.isPrimary || event.button !== 0) return
    canvas.setPointerCapture(event.pointerId)
    drag = { x: event.clientX, y: event.clientY }
  }

  function move(dx, dy) {
    const next = portraitCrop(image.naturalWidth, image.naturalHeight, zoom,
      crop.left + crop.size / 2 - dx, crop.top + crop.size / 2 - dy)
    x = next.left + next.size / 2
    y = next.top + next.size / 2
    changed = true
  }

  function pan(event) {
    if (!drag || !canvas.hasPointerCapture(event.pointerId)) return
    const scale = crop.size / canvas.clientWidth
    move((event.clientX - drag.x) * scale, (event.clientY - drag.y) * scale)
    drag = { x: event.clientX, y: event.clientY }
  }

  function keyPan(event) {
    if (!image || event.target === input || event.target.type === 'range' || event.altKey || event.ctrlKey || event.metaKey) return
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
    if (!delta) return
    event.preventDefault()
    move(delta[0] * crop.size / 32, delta[1] * crop.size / 32)
  }

  function save() {
    try {
      const value = image ? encodePortrait(canvas) : ''
      if (savePortrait(value)) close()
      else error = 'portrait.storage'
    } catch {
      error = 'portrait.invalid'
    }
  }
</script>

<svelte:window on:keydown={keyPan} />

<Modal title={$t('printPdf.portrait')} on:close={close}>
  <div class="editor" style:--night={theme.night} style:--sky={theme.sky} aria-busy={busy}>
    {#if image}
      <canvas bind:this={canvas} width={PORTRAIT_SIZE} height={PORTRAIT_SIZE}
        aria-label={$t('printPdf.portrait')} on:pointerdown={startDrag} on:pointermove={pan}
        on:lostpointercapture={() => drag = null}></canvas>
      <p>{$t('portrait.hint')}</p>
      <div class="zoom-row">
        <label>{$t('portrait.zoom')}
          <input type="range" min="1" max="4" step="0.05" bind:value={zoom} on:input={() => changed = true} />
        </label>
        <button type="button" class="btn" on:click={() => { center(); changed = true }}>{$t('portrait.center')}</button>
      </div>
    {:else}
      <button class="emblem" type="button" aria-label={$t('portrait.add')} disabled={busy} on:click={() => input.click()}>
        <CharacterAvatar {theme} />
      </button>
      <p>{$t('portrait.formats')}</p>
    {/if}
    <input type="file" hidden bind:this={input} accept="image/jpeg,image/png,image/webp" on:change={selectFile} />
    <div class="actions">
      <button type="button" class="btn" class:btn-accent={!image} disabled={busy} on:click={() => input.click()}>
        {$t(image ? 'portrait.replace' : 'portrait.choose')}
      </button>
      {#if portrait && (image || !changed)}
        <button type="button" class="btn btn-danger" disabled={busy} on:click={() => { image = null; changed = true; error = '' }}>
          {$t('portrait.remove')}
        </button>
      {/if}
    </div>
    <p>{$t('portrait.local')}</p>
    {#if error}<p role="alert">{$t(error)}</p>{/if}
  </div>
  <div class="modal-actions">
    <button class="btn" type="button" on:click={close}>{$t('common.cancel')}</button>
    {#if image || changed}
      <button class="btn btn-accent" type="button" disabled={busy || !changed} on:click={save}>
        {$t(image ? 'portrait.save' : 'portrait.restore')}
      </button>
    {/if}
  </div>
</Modal>

<style>
  .editor { display: grid; justify-items: center; gap: 14px; padding: 4px 0 16px; border-bottom: 1px solid var(--border); }
  .emblem, canvas {
    display: block; border-radius: 50%; border: 0;
    box-shadow: 0 0 0 2px var(--night), 0 0 0 4px #dfbc74, var(--shadow);
  }
  .emblem { width: 112px; height: 112px; padding: 6px; cursor: pointer; background: radial-gradient(ellipse at bottom, var(--sky), var(--night) 85%); }
  canvas { width: min(250px, 68vw, 36dvh); height: auto; touch-action: none; cursor: grab; }
  canvas:active { cursor: grabbing; }
  .zoom-row, label, .actions { display: flex; align-items: center; justify-content: center; gap: 10px; }
  .zoom-row { width: min(100%, 380px); }
  label { flex: 1; min-width: 0; color: var(--text); font: 600 14px var(--font-body); }
  input[type="range"] { flex: 1; min-width: 0; padding: 0; margin: 0; cursor: pointer; }
  .actions { flex-wrap: wrap; }
  p { color: var(--text-muted); margin: 0; font-size: 13px; line-height: 1.5; text-align: center; }
  p[role="alert"] { color: var(--danger); }
  button:disabled { opacity: .55; cursor: default; }
</style>
