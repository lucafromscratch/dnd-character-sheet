<script>
  import Modal from './ui/Modal.svelte'
  import { t, format } from '../i18n/index.js'
  import { showNotice } from '../stores/dialog.js'
  import { downloadJson, publish, requireArchive } from '../stores/archive.js'
  import { loadCustomLibrary } from '../stores/customLibrary.js'
  import { flushJournals, journalsImported, notesProblem } from '../stores/notes.js'
  import { exportDeviceBackup, previewDeviceBackup, BackupChanged, MissingOriginal } from '../stores/deviceBackup.js'

  export let close
  let picker
  let busy = false
  let problem = ''
  let plan
  let copies = false
  $: rows = Object.entries(plan?.counts ?? {})
  $: duplicates = rows.some(([key, row]) => key !== 'homebrew' && row.duplicates)
  $: additions = rows.reduce((total, [key, row]) =>
    total + row.total - (copies && key !== 'homebrew' ? 0 : row.duplicates), 0)

  async function run(action) {
    if (busy) return
    busy = true
    problem = ''
    try {
      requireArchive()
      if (!await flushJournals() || ['loadError', 'saveError', 'recoveryError', 'conflict'].includes($notesProblem)) {
        problem = 'diary'
        return
      }
      await action()
    } catch (error) {
      if (error instanceof BackupChanged) {
        plan = null
        problem = 'changed'
      } else if (error instanceof MissingOriginal) problem = 'missing'
      else if (error?.name === 'QuotaExceededError') problem = 'quota'
      else if (error instanceof SyntaxError || error.issues) problem = 'invalid'
      else problem = 'failed'
    } finally { busy = false }
  }
  function download() {
    return run(async () => {
      const file = await exportDeviceBackup()
      downloadJson(file, 'backup-5e-' + file.exportedAt.slice(0, 10) + '.json')
    })
  }
  function select() {
    const file = picker.files[0]
    picker.value = ''
    if (!file) return
    copies = false
    return run(async () => { plan = await previewDeviceBackup(JSON.parse(await file.text())) })
  }
  function restore() {
    return run(async () => {
      const result = await plan.restore(copies, name =>
        format($t('archive.copyName'), { name: name || $t('common.unnamed') }))
      if (result.models || result.rows.length) await loadCustomLibrary()
      if (result.rows.length) publish(result.rows)
      if (result.campaigns) await journalsImported()
      close()
      showNotice($t('device.restored'))
    })
  }
</script>

<Modal title={$t('device.title')} on:close={() => !busy && close()}>
  {#if plan}
    <h3>{$t('device.preview')}</h3>
    <table>
      <thead><tr><th>{$t('device.section')}</th><th>{$t('device.total')}</th><th>{$t('device.duplicates')}</th></tr></thead>
      <tbody>
        {#each rows as [key, row]}
          <tr><th scope="row">{$t('device.' + key)}</th><td>{row.total}</td><td>{row.duplicates}</td></tr>
        {/each}
      </tbody>
    </table>
    {#if plan.collisions.length}
      <details>
        <summary>{$t('device.collisions')}</summary>
        <ul>{#each plan.collisions as name}<li>{name || $t('common.unnamed')}</li>{/each}</ul>
      </details>
    {/if}
    <p>{$t('device.policy')}</p>
    {#if duplicates}
      <label><input type="checkbox" disabled={busy} bind:checked={copies} /> {$t('device.copies')}</label>
    {/if}
    {#if plan.repairs.length}
      <p>{$t('archive.reviewRepairs')}</p>
      {#each plan.repairs as repair}
        <div>{repair.field} · {repair.before} → {repair.after}</div>
      {/each}
    {/if}
    <div class="actions">
      <button class="btn" disabled={busy} on:click={() => { plan = null; problem = '' }}>{$t('common.cancel')}</button>
      <button class="btn btn-accent keep-label" disabled={busy || !additions} on:click={restore}>
        {format($t(plan.repairs.length ? 'device.accept' : 'device.restore'), { count: additions })}
      </button>
    </div>
  {:else}
    <p>{$t('device.info')}</p>
    <p>{$t('device.exclude')}</p>
    <div class="actions">
      <button class="btn btn-accent keep-label" disabled={busy} on:click={download}>{$t('archive.exportBackup')}</button>
      <input hidden type="file" accept=".json,application/json" bind:this={picker} on:change={select} />
      <button class="btn keep-label" disabled={busy} on:click={() => picker.click()}>{$t('device.import')}</button>
    </div>
  {/if}
  {#if problem}<p role="alert">{$t('device.' + problem)}</p>{/if}
  {#if busy}<p role="status">{$t('device.busy')}</p>{/if}
</Modal>

<style>
  p, label { line-height: 1.5; margin-block: 12px; }
  table { width: 100%; border-collapse: collapse; }
  td, th { text-align: right; padding-block: 6px; border-bottom: 1px solid var(--border); }
  th:first-child { text-align: left; }
  summary { cursor: pointer; margin-top: 10px; }
  .actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 16px; }
  .actions button { flex: auto; }
</style>
