<script>
  import { getContext } from 'svelte'
  import { t, format } from '../../i18n/index.js'
  import { askConfirm } from '../../stores/dialog.js'
  import { customLibrary, customUnavailable, replaceLibrary, writeModel, libraryError } from '../../stores/customLibrary.js'
  import { customSchema, customGroups, editorKinds, customCount, mergeCustom } from '../../lib/customContent.js'
  import { normalizeSearch } from './selection.js'
  import { customReference } from '../../lib/catalogChoices.js'
  import ManualInfoButton from './ManualInfoButton.svelte'
  import EntryEditor from './EntryEditor.svelte'
  import Modal from './Modal.svelte'
  import RemoveButton from './RemoveButton.svelte'

  const manager = getContext('packageManager')
  let open = false
  let editor = null
  let group = 'weapons'
  let query = ''
  let picker
  let failure = ''
  let busy = false
  let merge = false
  $: count = customCount($customLibrary)
  $: rows = $customLibrary.data[group].filter(row => normalizeSearch(row.name).includes(normalizeSearch(query)))

  async function manage() {
    busy = true
    failure = ''
    try {
      await manager.loadDetails()
      open = true
    } catch { failure = $t('common.loadError') }
    finally { busy = false }
  }

  function download() {
    const file = new Blob([JSON.stringify($customLibrary, null, 2)], { type: 'application/json' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(file)
    link.download = 'homebrew.json'
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }

  async function upload() {
    const file = picker.files[0]
    picker.value = ''
    if (!file || busy) return
    busy = true
    failure = ''
    try {
      const library = customSchema.parse(JSON.parse(await file.text()))
      const current = $customLibrary
      const next = merge ? mergeCustom(current, library) : library
      const message = format($t(merge ? 'custom.confirmMerge' : 'custom.confirm'), {
        count: customCount(library), old: count, replaced: count + customCount(library) - customCount(next),
      })
      if (await askConfirm(message, { danger: !merge && !!count, confirmLabel: $t(merge ? 'custom.merge' : 'custom.import') })) {
        if (current !== $customLibrary) throw new Error('Library changed')
        await replaceLibrary(next)
      }
    } catch (error) {
      failure = libraryError(error, $t)
    } finally {
      busy = false
    }
  }

  async function remove(row) {
    if (!await askConfirm(format($t('custom.delete'), { name: row.name }))) return
    try {
      await writeModel(group, row, true)
    } catch (error) {
      failure = libraryError(error, $t)
    }
  }
</script>

<section class="custom-library">
  <h3>{$t('custom.title')} · {count}</h3>
  {#if $customUnavailable}
    <p role="alert">{$t('custom.unavailable')}</p>
  {:else}
    <p>{$t('custom.hint')}</p>
    <div class="actions">
      <button type="button" class="btn btn-accent" disabled={busy} on:click={manage}>{$t('custom.manage')}</button>
      <input type="file" hidden accept=".json,application/json" bind:this={picker} on:change={upload} />
      <button type="button" class="btn" disabled={busy} on:click={() => { merge = true; picker.click() }}>{$t('custom.merge')}</button>
      <button type="button" class="btn" disabled={busy} on:click={() => { merge = false; picker.click() }}>{$t('custom.import')}</button>
      <button type="button" class="btn" on:click={download}>{$t('custom.export')}</button>
    </div>
    {#if failure && !open}<p role="alert">{failure}</p>{/if}
  {/if}
</section>

{#if open}
  <Modal wide title={$t('custom.title')} on:close={() => open = false}>
    <div class="library-tools">
      <select aria-label={$t('reference.filter')} bind:value={group} on:change={() => query = ''}>
        {#each customGroups as key}
          <option value={key}>{$t('custom.' + key)} ({$customLibrary.data[key].length})</option>
        {/each}
      </select>
      <input type="search" bind:value={query} placeholder={$t('custom.search')} aria-label={$t('custom.search')} />
      <button type="button" class="btn btn-accent" on:click={() => editor = {}}>{$t('custom.create')}</button>
    </div>
    {#if failure}<p role="alert">{failure}</p>{/if}
    {#each rows as row (row.id)}
      <div class="library-item">
        <div><strong>{row.name}</strong>
          <p>{row.damageDice || row.school || row.description || ''}</p>
        </div>
        <ManualInfoButton reference={customReference(group, row)} name={row.name} />
        <button type="button" class="btn" on:click={() => editor = { entry: row }}>{$t('common.edit')}</button>
        <RemoveButton label={$t('common.delete') + ' · ' + row.name} on:click={() => remove(row)} />
      </div>
    {:else}
      <p>{$t('custom.empty')}</p>
    {/each}
  </Modal>
{/if}
{#if editor}
  <EntryEditor shared kind={editorKinds[group]} feat={group === 'feats'} {...editor}
    on:save={() => { editor = null; query = '' }} on:close={() => editor = null} />
{/if}

<style>
  .custom-library { border-top: 1px solid var(--border); padding-top: 16px; }
  h3 { margin: 0; color: var(--text-muted); font: 600 12px var(--font-body); text-transform: uppercase; letter-spacing: .04em; }
  p { color: var(--text-muted); font: 400 14px/1.45 var(--font-body); margin: 8px 0; }
  [role="alert"] { color: var(--danger); }
  .actions, .library-tools { display: flex; flex-wrap: wrap; gap: 8px; }
  .library-tools { margin-bottom: 12px; }
  .btn, select, input { min-height: 44px; font-size: 14px; }
  select, input { min-width: 0; flex: 1 1 180px; }
  .library-item { display: grid; grid-template-columns: minmax(0, 1fr) auto auto auto; align-items: center; gap: 8px; padding: 10px 0; border-top: 1px solid var(--border); overflow-wrap: anywhere; }
  @media (max-width: 480px) {
    .library-item { grid-template-columns: 1fr auto auto; }
    .library-item > div { grid-column: 1 / -1; }
  }
  .library-item p { margin: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
</style>
