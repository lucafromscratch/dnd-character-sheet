<script>
  import { onMount, createEventDispatcher } from 'svelte'
  import { format, t } from '../../i18n/index.js'
  import { characterSheet } from '../../lib/pdf/sheet.js'
  import SheetPage from '../SheetPage.svelte'
  import Modal from '../ui/Modal.svelte'

  export let character
  export let distanceUnit
  const dispatch = createEventDispatcher()
  export let sheet
  let options = { details: true, spells: true }
  let current = 0
  let url = ''
  let filename
  let failed = false

  let generation = 0
  function release() {
    const previous = url
    if (previous) setTimeout(() => URL.revokeObjectURL(previous), 30000)
    url = ''
  }
  async function prepare(next) {
    const id = ++generation
    options = next
    failed = false
    release()
    try {
      sheet = characterSheet(character, distanceUnit, options)
      current = Math.min(current, sheet.pages.length - 1)
      if (sheet.needsSystemFonts) return
      const { encodeSheetPdf, characterPdfFilename } = await import('../../lib/printCharacterPdf.js')
      if (id !== generation) return
      filename = characterPdfFilename(character)
      const blob = await encodeSheetPdf(sheet)
      if (id === generation) url = URL.createObjectURL(blob)
    } catch (error) {
      if (id !== generation) return
      console.error('Could not generate the character sheet PDF.', error)
      failed = true
    }
  }

  onMount(() => {
    prepare(options)
    return () => {
      generation++
      release()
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
    {#if sheet.hasDetails || sheet.hasSpells}
      <div class="options">
        {#if sheet.hasDetails}
          <label><input type="checkbox" checked={options.details}
            on:change={e => prepare({ ...options, details: e.currentTarget.checked })} />
            {$t('printOptions.details')}</label>
        {/if}
        {#if sheet.hasSpells}
          <label><input type="checkbox" checked={options.spells}
            on:change={e => prepare({ ...options, spells: e.currentTarget.checked })} />
            {$t('printPdf.spellDescriptions')}</label>
        {/if}
      </div>
    {/if}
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
  .preview { margin: auto; width: min(100%, max(170px, (88dvh - 255px) * 0.7)); border: 1px solid var(--border); }
  .options { margin-top: 8px; }
  .options label { display: flex; align-items: center; gap: 9px; font-size: 13px; min-height: 34px; cursor: pointer; }
  .options input { width: 18px; height: 18px; margin: 0; accent-color: var(--accent); }
  .pager { margin-top: 10px; display: flex; justify-content: center; align-items: center; gap: 16px; }
  .pager span { min-width: 100px; text-align: center; font-size: 12px; font-weight: 600; }
  .pager button { font: 24px/1 var(--font-body); width: 44px; height: 44px; }
  [role="alert"] { color: var(--danger); }
  .modal-actions { margin-top: 10px; }
  .modal-actions .btn { flex: 1; text-decoration: none; min-height: 44px; }
</style>
