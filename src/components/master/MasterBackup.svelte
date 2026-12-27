<script>
  import { t, format } from '../../i18n/index.js'
  import { askConfirm, showNotice } from '../../stores/dialog.js'
  import { downloadJson } from '../../stores/archive.js'
  import { exportMasterBackup, restoreMasterBackup } from '../../lib/masterBackup.js'
  import Modal from '../ui/Modal.svelte'

  export let counts
  export let close
  export let refresh
  let picker
  let busy = false

  async function download() {
    busy = true
    try {
      const file = await exportMasterBackup()
      downloadJson(file, 'master-5e-' + file.exportedAt.slice(0, 10) + '.json')
    } catch {
      await showNotice($t('master.exportFailed'))
    } finally { busy = false }
  }

  async function restore() {
    const file = picker.files[0]
    picker.value = ''
    if (!file || busy) return
    busy = true
    try {
      const restored = await restoreMasterBackup(JSON.parse(await file.text()), summary =>
        askConfirm(format($t('master.backupCounts'), summary) + '\n' + $t('master.restoreHint'),
          { danger: false, confirmLabel: $t('master.restore') }))
      if (!restored) return
      close()
      await refresh()
      await showNotice($t('master.restored'))
    } catch (error) {
      const invalid = error instanceof SyntaxError || error.issues
      await showNotice($t(invalid ? 'master.invalidBackup' : 'master.restoreFailed'))
    } finally { busy = false }
  }
</script>

<Modal title={$t('master.backup')} on:close={() => !busy && close()}>
  <strong>{format($t('master.backupCounts'), counts)}</strong>
  <p>{$t('master.backupHint')}</p>
  <div class="actions">
    <button class="btn btn-accent keep-label" disabled={busy || !(counts.maps || counts.monsters || counts.encounters)}
      on:click={download}>{$t('archive.exportBackup')}</button>
    <input hidden type="file" accept=".json,application/json" bind:this={picker} on:change={restore}/>
    <button class="btn keep-label" disabled={busy} on:click={() => picker.click()}>{$t('master.importBackup')}</button>
  </div>
</Modal>

<style>
  p { color: var(--text-muted); line-height: 1.5; margin: 12px 0 20px; }
  .actions { display: flex; flex-wrap: wrap; gap: 10px; }
  .actions button { flex: auto; }
</style>
