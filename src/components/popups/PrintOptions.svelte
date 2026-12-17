<script>
  import { onMount, createEventDispatcher } from 'svelte'
  import { format, t } from '../../i18n/index.js'
  import { characterSheet } from '../../lib/pdf/sheet.js'
  import SheetPage from '../SheetPage.svelte'
  import Modal from '../ui/Modal.svelte'

  export let character
  export let distanceUnit
  const dispatch = createEventDispatcher()
  let sheet
  let current = 0
  let url = ''
  let filename
  let failed = false

  onMount(() => {
    let closed = false
    async function prepare() {
      sheet = characterSheet(character, distanceUnit)
      if (sheet.needsSystemFonts) return
      const { encodeSheetPdf, characterPdfFilename } = await import('../../lib/printCharacterPdf.js')
      if (closed) return
      filename = characterPdfFilename(character)
      const blob = await encodeSheetPdf(sheet)
      if (!closed) url = URL.createObjectURL(blob)
    }
    prepare().catch(error => {
      console.error('Could not generate the character sheet PDF.', error)
      failed = true
    })
    return () => {
      closed = true
      if (url) setTimeout(() => URL.revokeObjectURL(url), 30000)
    }
  })
</script>

<Modal title={$t('printOptions.title')} on:close={() => dispatch('close')}>
  {#if sheet}
    <div class="preview"><SheetPage items={sheet.pages[current]} /></div>
    <div class="pager">
      <button class="btn" aria-label={$t('printOptions.previous')} disabled={!current} on:click={() => current--}>‹</button>
      <span aria-live="polite">{format($t('printPdf.pageOf'), { page: current + 1, total: sheet.pages.length })}</span>
      <button class="btn" aria-label={$t('printOptions.next')} disabled={current === sheet.pages.length - 1} on:click={() => current++}>›</button>
    </div>
    {#if sheet.needsSystemFonts}
      <p role="status">{$t('printOptions.systemFonts')}</p>
    {/if}
    <div class="modal-actions">
      <button class="btn" on:click={() => window.print()}>{$t('printOptions.print')}</button>
      {#if url}
        <a class="btn btn-accent" href={url} download={filename}>{$t('printOptions.create')}</a>
      {:else if !failed && !sheet.needsSystemFonts}
        <span role="status">{$t('printOptions.preparing')}</span>
      {/if}
    </div>
  {/if}
  {#if failed}
    <p role="alert">{$t('header.printError')}</p>
  {/if}
</Modal>

<style>
  .preview { margin: auto; width: min(100%, 41dvh); border: 1px solid var(--border); }
  .pager { margin-top: 10px; display: flex; justify-content: center; align-items: center; gap: 16px; }
  .pager span { min-width: 100px; text-align: center; font-size: 12px; font-weight: 600; }
  .pager button { font: 24px/1 var(--font-body); width: 44px; height: 44px; }
  [role="alert"] { color: var(--danger); }
  .modal-actions { margin-top: 10px; }
  .modal-actions .btn { flex: 1; text-decoration: none; min-height: 44px; }
</style>
