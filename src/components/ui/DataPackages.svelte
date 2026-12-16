<script>
  import { getContext, tick } from 'svelte'
  import { format, t } from '../../i18n/index.js'
  import { askConfirm } from '../../stores/dialog.js'
  import { PackageConflictError } from '../../lib/data/packageStorage.js'

  const manager = getContext('packageManager')
  const { manifests, problem } = manager
  let picker
  let errorMessage
  let busy = false
  let failure
  const label = pack => [pack.name || $t('dataPackages.unknown'), pack.version, pack.id].filter(Boolean).join(' · ')

  async function report(key, details) {
    failure = { key, details }
    await tick()
    errorMessage?.scrollIntoView({ block: 'nearest' })
  }

  async function apply(save, message, action, danger) {
    if (!await askConfirm(message, { danger, confirmLabel: $t('dataPackages.' + action) })) return
    try {
      await save()
      window.location.reload()
    } catch (error) {
      if (error instanceof PackageConflictError) return report('conflict')
      return report(error?.name === 'QuotaExceededError' ? 'quota' : 'saveFailed')
    }
  }

  async function importFile() {
    const file = picker.files[0]
    picker.value = ''
    if (!file || busy) return
    busy = true
    failure = null
    try {
      const input = JSON.parse(await file.text())
      if (input?.manifest?.schemaVersion === 1) return report('unsupported')
      const { previous, save } = manager.prepareImport(input)
      const message = format($t(previous ? 'dataPackages.confirmReplace' : 'dataPackages.confirmImport'), {
        pack: label(input.manifest), previous: previous && label(previous),
      })
      await apply(save, message, previous ? 'replace' : 'install', Boolean(previous))
    } catch (error) {
      if (error instanceof SyntaxError) return report('invalidJson')
      if (error instanceof DOMException) return report('readFailed')
      await report('invalid', error.message)
    } finally {
      busy = false
    }
  }

  async function remove(index) {
    if (busy) return
    busy = true
    failure = null
    try {
      const reset = index === undefined
      const { save } = reset ? manager.prepareReset() : manager.prepareRemoval(index)
      const message = reset ? $t('dataPackages.confirmReset')
        : format($t('dataPackages.confirmRemove'), { pack: label(manifests[index]) })
      await apply(save, message, 'uninstall', true)
    } catch (error) {
      await report('required', error.message)
    } finally {
      busy = false
    }
  }
</script>

<section aria-label={$t('dataPackages.title')} aria-busy={busy}>
  <h3>{$t('dataPackages.title')}</h3>
  {#if problem}
    <p role="status">{$t('dataPackages.' + problem)}</p>
    {#if manager.details}
      <details>
        <summary>{$t('dataPackages.details')}</summary>
        <p>{manager.details}</p>
      </details>
    {/if}
  {/if}

  {#if problem !== 'storageUnavailable'}
    {#if manifests.length}
      <ol>
        {#each manifests as pack, index}
          <li>
            <div>
              <strong>{pack.name || $t('dataPackages.unknown')}</strong>
              <span>{[pack.id, pack.version].filter(Boolean).join(' · ')}</span>
            </div>
            <button type="button" class="btn btn-danger" disabled={busy}
              aria-label={format($t('dataPackages.removeNamed'), { name: pack.name || pack.id || index + 1 })}
              on:click={() => remove(index)}>{$t('dataPackages.remove')}</button>
          </li>
        {/each}
      </ol>
      {#if manifests.length > 1}
        {#if problem === 'inactive' || failure?.key === 'required'}
          <button type="button" class="btn btn-danger" disabled={busy} on:click={() => remove()}>{$t('dataPackages.reset')}</button>
        {:else}
          <p>{$t('dataPackages.priority')}</p>
        {/if}
      {/if}
    {:else}
      <p>{$t('dataPackages.empty')}</p>
    {/if}

    <p>{$t('dataPackages.local')}</p>
    <input type="file" hidden accept=".json,application/json" bind:this={picker} on:change={importFile} />
    <button type="button" class="btn btn-accent" disabled={busy} on:click={() => picker.click()}>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <path d="M12 16V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>
      </svg>
      {$t('dataPackages.import')}
    </button>
    {#if failure}
      <div role="alert" bind:this={errorMessage}>
        {$t('dataPackages.' + failure.key)}
        {#if failure.details}<p>{failure.details}</p>{/if}
      </div>
    {/if}
  {/if}
  {#if problem === 'storageUnavailable' || failure?.key === 'conflict'}
    <button type="button" class="btn" on:click={() => window.location.reload()}>{$t('dataPackages.reload')}</button>
  {/if}
</section>

<style>
  section {
    display: grid; gap: 9px; min-width: 0; border-top: 1px solid var(--border);
    padding-top: 16px; font-size: 14px; line-height: 1.4; overflow-wrap: anywhere;
  }
  h3 { margin: 0; color: var(--text-muted); font-size: 12px; text-transform: uppercase; letter-spacing: .04em; }
  p, ol { margin: 0; padding: 0; }
  p, span { color: var(--text-muted); }
  ol { display: grid; gap: 6px; list-style: none; }
  li { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  span { display: block; font-size: 12px; }
  .btn { min-height: 44px; }
  /* This full-width action keeps its text next to the icon on phones. */
  .btn.btn-accent { font-size: 13px; }
  .btn-danger { flex: none; }
  .btn:disabled { opacity: .6; cursor: wait; }
  summary { cursor: pointer; }
  [role="alert"] { color: var(--danger); }
  details p, [role="alert"] p { font-size: 13px; white-space: pre-line; max-height: 8rem; overflow: auto; }
</style>
