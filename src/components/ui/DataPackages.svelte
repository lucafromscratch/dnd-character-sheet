<script>
  import { getContext, tick } from 'svelte'
  import { format, t } from '../../i18n/index.js'
  import { flushCharacterSave } from '../../stores/character.js'
  import { askConfirm, showNotice } from '../../stores/dialog.js'
  import { PackageConflictError } from '../../lib/data/packageStorage.js'
  import { bundledSource, phbId } from '../../lib/data/sourceIndex.js'

  const manager = getContext('packageManager')
  const { manifests, problem, srdEnabled } = manager
  const hasActiveBooks = !problem && manifests.some(pack => !manager.disabled.has(pack.id))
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
    await saveAndReload(save)
  }

  async function saveAndReload(save) {
    try {
      if (!await flushCharacterSave()) return showNotice($t('archive.failed'))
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

  async function toggleSrd() {
    if (busy) return
    busy = true
    failure = null
    try {
      const { save } = await manager.prepareSrdToggle()
      const message = $t(srdEnabled ? 'dataPackages.disableSrd' : 'dataPackages.enableSrd')
      const confirmLabel = $t(srdEnabled ? 'custom.disable' : 'custom.enable')
      if (await askConfirm(message, { danger: false, confirmLabel })) await saveAndReload(save)
    } catch (error) {
      if (srdEnabled) await report('needsSrd')
      else await report('enableSrdFailed', error.message)
    } finally {
      busy = false
    }
  }

  async function toggle(index) {
    if (busy) return
    busy = true
    failure = null
    try {
      const { save, restoreSrd } = manager.prepareToggle(index)
      const pack = manifests[index]
      const enabling = manager.disabled.has(pack.id)
      const useSrd = !enabling && pack.id === phbId && (srdEnabled || restoreSrd)
      const message = format($t('custom.toggle'), { name: pack.name })
        + (restoreSrd ? ' ' + $t('dataPackages.restoreSrd') : '')
        + (useSrd ? ' ' + $t('dataPackages.phbToSrd') : '')
      const action = enabling ? 'custom.enable' : 'custom.disable'
      if (await askConfirm(message, { danger: false, confirmLabel: $t(action) })) await saveAndReload(save)
    } catch (error) {
      await report(srdEnabled ? 'required' : 'reactivateSrd', error.message)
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
      const { save, restoreSrd } = reset ? manager.prepareReset() : manager.prepareRemoval(index)
      const message = reset ? $t('dataPackages.confirmReset')
        : format($t('dataPackages.confirmRemove'), { pack: label(manifests[index]) })
      await apply(save, message + (restoreSrd ? ' ' + $t('dataPackages.restoreSrd') : ''), 'uninstall', true)
    } catch (error) {
      await report(srdEnabled ? 'required' : 'reactivateSrd', error.message)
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
      <div class="srd">
        <div>
          <strong>{bundledSource.name}</strong>
          <span>{$t(srdEnabled ? 'dataPackages.srdOn' : 'dataPackages.srdOff')}</span>
        </div>
        <button type="button" class="btn" disabled={busy || !hasActiveBooks}
          aria-label={$t(srdEnabled ? 'custom.disable' : 'custom.enable') + ' ' + bundledSource.name}
          on:click={toggleSrd}>
          {$t(srdEnabled ? 'custom.disable' : 'custom.enable')}
        </button>
      </div>
      {#if !hasActiveBooks && !problem}<p>{$t('dataPackages.noActiveBooks')}</p>{/if}
      <ol>
        {#each manifests as pack, index}
          <li>
            <div>
              <strong>{pack.name || $t('dataPackages.unknown')}</strong>
              <span>{[pack.id, pack.version].filter(Boolean).join(' · ')}</span>
            </div>
            {#if pack.id}
              <button type="button" class="btn" disabled={busy} on:click={() => toggle(index)}>
                {$t(manager.disabled.has(pack.id) ? 'custom.enable' : 'custom.disable')}
              </button>
            {/if}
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
    <button type="button" class="btn" on:click={() => saveAndReload(() => {})}>{$t('dataPackages.reload')}</button>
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
  li, .srd { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
  li div, .srd div { flex: 1 1 140px; min-width: 0; }
  .srd { padding-bottom: 9px; border-bottom: 1px solid var(--border); }
  span { display: block; font-size: 12px; }
  .btn { min-height: 44px; }
  /* This full-width action keeps its text next to the icon on phones. */
  .btn.btn-accent { font-size: 13px; }
  .btn-danger { flex: none; }
  .btn:disabled { opacity: .6; cursor: not-allowed; }
  summary { cursor: pointer; }
  [role="alert"] { color: var(--danger); }
  details p, [role="alert"] p { font-size: 13px; white-space: pre-line; max-height: 8rem; overflow: auto; }
</style>
