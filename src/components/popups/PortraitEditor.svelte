<script>
  import { createEventDispatcher, onMount } from 'svelte'
  import { format, t } from '../../i18n/index.js'
  import { savePortrait } from '../../stores/character.js'
  import { MAX_ORIGINAL_BYTES, SHEET_PORTRAIT, isPortraitOriginal, portraitCrop, renderPortrait, encodePortrait } from '../../lib/portrait.js'
  import Modal from '../ui/Modal.svelte'
  import CharacterAvatar from '../ui/CharacterAvatar.svelte'

  export let portrait
  export let original = ''
  export let frame = null
  export let theme

  const dispatch = createEventDispatcher()
  const close = () => dispatch('close')
  let input
  let canvas
  let image
  let source = ''
  let keepProfile = false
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

  function readFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result)
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(file)
    })
  }

  async function load(file) {
    error = ''
    busy = true
    try {
      const url = file ? await readFile(file) : original || portrait
      if (!isPortraitOriginal(url)) throw new Error('Invalid image')
      const next = new Image()
      next.src = url
      await next.decode()
      if (!next.naturalWidth || !next.naturalHeight) throw new Error('Empty image')
      // A legacy avatar has no coordinates on the original. Keep it byte-for-byte
      // when the user reattaches that original, until they choose a new crop.
      keepProfile = Boolean(portrait && (file ? image && !source : original && !frame))
      image = next
      source = (file || original) ? url : ''
      if (!file && original && frame) {
        x = frame.x * next.naturalWidth
        y = frame.y * next.naturalHeight
        zoom = frame.zoom
      } else center()
      changed = Boolean(file)
    } catch {
      error = 'portrait.invalid'
    } finally {
      busy = false
    }
  }

  onMount(() => { if (original || portrait) load() })

  function selectFile() {
    const file = input.files[0]
    input.value = ''
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > MAX_ORIGINAL_BYTES) {
      error = 'portrait.invalid'
      return
    }
    load(file)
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
    if (!image || keepProfile || event.target === input || event.target.type === 'range' || event.altKey || event.ctrlKey || event.metaKey) return
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
    if (!delta) return
    event.preventDefault()
    move(delta[0] * crop.size / 32, delta[1] * crop.size / 32)
  }

  async function save() {
    busy = true
    try {
      const value = !image ? '' : keepProfile ? portrait : encodePortrait(canvas)
      const position = image && source && !keepProfile ? { x: x / image.naturalWidth, y: y / image.naturalHeight, zoom } : null
      if (await savePortrait(value, image ? source : '', position)) close()
      else error = 'portrait.storage'
    } catch {
      error = 'portrait.invalid'
    } finally {
      busy = false
    }
  }
</script>

<svelte:window on:keydown={keyPan} />

<Modal title={$t('printPdf.portrait')} on:close={close}>
  <div class="editor" style:--night={theme.night} style:--sky={theme.sky} aria-busy={busy}>
    {#if image}
      <div class="previews">
        <figure>
          <div class="crop">
            {#if keepProfile}
              <img src={portrait} alt={$t('portrait.profile')} />
            {:else}
              <canvas bind:this={canvas} aria-label={$t('portrait.profile')}
                on:pointerdown={startDrag} on:pointermove={pan} on:lostpointercapture={() => drag = null}></canvas>
            {/if}
          </div>
          <figcaption>{$t('portrait.profile')}</figcaption>
        </figure>
        {#if source}
          <figure>
            <img class="sheet" src={source} alt={$t('printPdf.portrait')} />
            <figcaption>{$t('portrait.sheet')}</figcaption>
          </figure>
        {/if}
      </div>
      {#if keepProfile}
        <button type="button" class="btn" on:click={() => { keepProfile = false; changed = true }}>{$t('portrait.reframe')}</button>
      {:else}
        <p>{$t(source ? 'portrait.hint' : 'portrait.legacy')}</p>
        <div class="zoom-row">
          <label>{$t('portrait.zoom')}
            <input type="range" min="1" max="4" step="0.05" bind:value={zoom} on:input={() => changed = true} />
          </label>
          <button type="button" class="btn" on:click={() => { center(); changed = true }}>{$t('portrait.center')}</button>
        </div>
      {/if}
    {:else}
      <button class="emblem" type="button" aria-label={$t('portrait.add')} disabled={busy} on:click={() => input.click()}>
        <CharacterAvatar {theme} />
      </button>
    {/if}
    <p>
      <strong>{format($t('portrait.recommended'), SHEET_PORTRAIT)}</strong>
      {$t('portrait.flexible')}
      {#if !image}<br />{$t('portrait.formats')}{/if}
    </p>
    <input type="file" hidden bind:this={input} accept="image/jpeg,image/png,image/webp" on:change={selectFile} />
    <div class="actions">
      <button type="button" class="btn" class:btn-accent={!image} disabled={busy} on:click={() => input.click()}>
        {$t(!image ? 'portrait.choose' : source ? 'portrait.replace' : 'portrait.attach')}
      </button>
      {#if (portrait || original) && (image || !changed)}
        <button type="button" class="btn btn-danger" disabled={busy} on:click={() => { image = null; changed = true; error = '' }}>
          {$t('portrait.remove')}
        </button>
      {/if}
    </div>
    {#if !image || source}<p>{$t('portrait.local')}</p>{/if}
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
  .editor { display: grid; justify-items: center; gap: 12px; padding: 4px 0 12px; border-bottom: 1px solid var(--border); }
  .emblem, .crop {
    display: block; border: 0;
    box-shadow: 0 0 0 2px var(--night), 0 0 0 4px #dfbc74, var(--shadow);
  }
  .emblem { width: 112px; height: 112px; border-radius: 50%; padding: 6px; cursor: pointer; background: radial-gradient(ellipse at bottom, var(--sky), var(--night) 85%); }
  .previews {
    --side: min(42vw, clamp(150px, 90dvh - 480px, 224px));
    display: flex; gap: clamp(16px, 5vw, 32px); align-items: center;
  }
  figure { margin: 0; text-align: center; }
  figcaption { margin-top: 10px; font-size: 13px; font-weight: 600; }
  .sheet {
    display: block; height: var(--side); width: calc(var(--side) * 8 / 9);
    object-fit: contain; background: white; outline: 1px solid var(--border-strong);
  }
  .crop { position: relative; width: var(--side); }
  .crop::after {
    content: ''; position: absolute; inset: 0; pointer-events: none; border-radius: 50%;
    border: 1px dashed white; filter: drop-shadow(0 0 1px black);
  }
  canvas, .crop img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; }
  canvas { touch-action: none; cursor: grab; }
  canvas:active { cursor: grabbing; }
  .zoom-row, label, .actions { display: flex; align-items: center; justify-content: center; gap: 10px; }
  .zoom-row { width: min(100%, 380px); }
  label { flex: 1; min-width: 0; color: var(--text); font: 600 14px var(--font-body); }
  input[type="range"] { flex: 1; min-width: 0; padding: 0; margin: 0; cursor: pointer; }
  .actions { flex-wrap: wrap; }
  p { color: var(--text-muted); margin: 0; font-size: 13px; line-height: 1.5; text-align: center; }
  strong { color: var(--text); }
  p[role="alert"] { color: var(--danger); }
  button:disabled { opacity: .55; cursor: default; }
</style>
