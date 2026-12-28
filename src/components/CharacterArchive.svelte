<script>
  import { t, format, locale } from '../i18n/index.js'
  import { askConfirm, showNotice } from '../stores/dialog.js'
  import { libraryError } from '../stores/customLibrary.js'
  import { openRecentCharacter, importCharacterJson } from '../stores/character.js'
  import {
    archiveRows, recentRows, archiveProblem, changeArchive, refreshArchive, archiveBackup, archiveFormat,
    restoreBackup, downloadJson, restoreCharacter, exportCharacterJson,
  } from '../stores/archive.js'
  import { PackageConflictError } from '../lib/data/packageStorage.js'
  import { CharacterConflict, fullCharacter, legacyFiles, readThumbnail } from '../lib/characterArchive.js'
  import { invalidSheetField } from '../lib/characterTransfer.js'
  import { characterLabel, inspectCharacterCatalog } from '../lib/characterCatalog.js'
  import { migrateLegacyCharacter } from '../lib/legacyMigration.js'
  import { classTheme } from '../lib/classTheme.js'
  import { normalizeSearch } from './ui/selection.js'
  import CharacterAvatar from './ui/CharacterAvatar.svelte'
  import VisiblePreview from './ui/VisiblePreview.svelte'
  import Modal from './ui/Modal.svelte'
  import RuleIcon from './ui/RuleIcon.svelte'

  export let busy = false
  let view = 'recent'
  let query = ''
  let menu = null
  let backup = false
  let collision = null
  let picker
  let undo = null

  const nameOf = sheet => sheet.name || $t('common.unnamed')
  const copyName = name => format($t('archive.copyName'), { name: name || $t('common.unnamed') })
  const descriptions = new WeakMap()
  function describe(row, tr) {
    const cached = descriptions.get(row)
    if (cached?.tr === tr) return cached
    const sheet = migrateLegacyCharacter(row.sheet)
    const classes = Array.isArray(sheet.classes) ? sheet.classes.filter(Boolean) : []
    const info = [
      classes.length ? classes.map(cl => characterLabel(sheet, 'classes', cl.classId) + ' ' + cl.level).join(' / ') : tr('home.noClass'),
      sheet.speciesId && characterLabel(sheet, 'species', sheet.speciesId),
    ].filter(Boolean).join(' · ')
    const timestamp = row.trashedAt || Number(sheet.meta.updatedAt)
    const time = Math.abs(timestamp) <= 8.64e15 ? timestamp : null
    const card = { row, sheet, info, time, theme: classTheme(classes), missing: inspectCharacterCatalog(sheet).missing.length, tr }
    descriptions.set(row, card)
    return card
  }
  $: unavailable = $archiveProblem === 'unavailable'
  $: active = $archiveRows.filter(row => !row.trashedAt)
  $: lists = {
    recent: $recentRows,
    all: active,
    trash: $archiveRows.filter(row => row.trashedAt).sort((a, b) => b.trashedAt - a.trashedAt),
  }
  $: cards = lists[view].map(row => describe(row, $t))
  $: visible = cards.filter(({ sheet, info }) => !query || normalizeSearch(sheet.name + ' ' + info).includes(normalizeSearch(query)))
  $: date = new Intl.DateTimeFormat($locale, { dateStyle: 'medium', timeStyle: 'short' })

  function select(key) {
    query = ''
    view = key
  }

  function invalidFile(field) {
    return showNotice(field ? format($t('home.invalidField'), { field }) : $t('home.invalidJson'))
  }

  function confirmRepairs(repairs) {
    const changes = repairs.map(({ field, before, after }) => field + '   ' + before + ' → ' + after)
    return askConfirm([$t('archive.reviewRepairs'), ...changes].join('\n'), {
      danger: false, confirmLabel: $t('archive.acceptRepairs'),
    })
  }

  async function run(action) {
    if (busy) return
    busy = true
    try {
      await action()
    } catch (error) {
      if (error instanceof CharacterConflict) {
        await refreshArchive()
        showNotice($t('archive.changed'))
      } else if (error instanceof SyntaxError) invalidFile(error.field)
      else if (error instanceof PackageConflictError || error.issues || error.name === 'QuotaExceededError') {
        showNotice(libraryError(error, $t))
      } else showNotice($t('archive.error'))
    } finally { busy = false }
  }

  function choose(record, sheet) {
    return new Promise(resolve => { collision = { record, sheet, resolve } })
  }

  function decide(decision) {
    collision.resolve(decision)
    collision = null
  }

  export function pick() {
    backup = false
    picker.click()
  }

  async function importFile() {
    const file = picker.files[0]
    picker.value = ''
    if (!file) return
    await run(async () => {
      const input = JSON.parse(await file.text())
      if (input?.format === 'dnd-campaign-notes') return showNotice($t('archive.wrongDiary'))
      if (input?.format === archiveFormat) {
        const count = input.characters?.length
        if (!count || input.version !== 1) return showNotice($t('home.invalidJson'))
        if (!await askConfirm(format($t('archive.confirmBackup'), { count }), {
          danger: false, confirmLabel: $t('archive.importBackup'),
        })) return
        if (!await restoreBackup(input, copyName, confirmRepairs)) return
        select('all')
        return showNotice(format($t('archive.restored'), { count }))
      }
      const result = await importCharacterJson(input, choose, copyName, confirmRepairs)
      if (!result) invalidFile(invalidSheetField(input))
      else if (result.conflicts) showNotice(format($t('home.homebrewConflict'), { count: result.conflicts }))
    })
  }

  const allowMissing = names => askConfirm(format($t('archive.missingPhoto'), {
    names: names.map(name => name || $t('common.unnamed')).join(', '),
  }), { danger: false, confirmLabel: $t('header.exportJson') })

  function perform(action) {
    const row = menu
    menu = null
    run(async () => {
      const name = nameOf(row.sheet)
      if (action === 'export') {
        const source = row.legacySnapshot ? row : await fullCharacter(row)
        const restored = await restoreCharacter(source.sheet)
        if (row.sheet.portraitKey && !restored.portraitOriginal && !await allowMissing([name])) return
        return exportCharacterJson(restored)
      }
      if (action === 'trash' || action === 'delete') {
        if (!await askConfirm(format($t('archive.confirm_' + action), { name }), {
          confirmLabel: $t(action === 'trash' ? 'archive.trashAction' : 'archive.delete'),
        })) return
      }
      const result = await changeArchive(row, action, copyName(name))
      undo = action === 'trash' ? result : null
      if (action === 'restore' || action === 'duplicate') select('all')
    })
  }

  function download() {
    backup = false
    run(async () => {
      const file = await archiveBackup(allowMissing)
      if (file) downloadJson(file, 'schede-5e-' + new Date().toISOString().slice(0, 10) + '.json')
    })
  }
</script>

<input hidden type="file" accept=".json,application/json" bind:this={picker} on:change={importFile} />
{#if $archiveProblem}
  <div class="notice" role="alert">
    <p>{$t('archive.' + $archiveProblem)}</p>
    <button class="btn" on:click={() => run(() => downloadJson(legacyFiles(), 'schede-v1.json'))}>{$t('archive.exportLegacy')}</button>
    <button class="btn" on:click={() => window.location.reload()}>{$t('common.retry')}</button>
  </div>
{/if}
{#if $archiveRows.length}
  <section class="recent-panel" aria-labelledby="archive-title" aria-busy={busy}>
    <header>
      <h2 id="archive-title">{$t('archive.title')}</h2>
      <button class="backup" disabled={busy || unavailable} aria-haspopup="dialog" on:click={() => backup = true}>
        <RuleIcon type="archive" size={18} /> {$t('archive.backup')}
      </button>
    </header>
    <div class="tools">
      <div class="tabs" role="group" aria-label={$t('archive.title')}>
        {#each ['recent', 'all', 'trash'] as key}
          <button type="button" aria-pressed={view === key} on:click={() => select(key)}>
            {$t('archive.' + key)}
            {#if key !== 'recent'}<small>{lists[key].length}</small>{/if}
          </button>
        {/each}
      </div>
      {#if view !== 'recent'}
        <input type="search" placeholder={$t('archive.search')} aria-label={$t('archive.search')} bind:value={query} />
      {/if}
    </div>
    {#if undo}
      <div class="undo" role="status">
        <span>{format($t('archive.trashed'), { name: nameOf(undo.sheet) })}</span>
        <button class="btn" on:click={() => { menu = undo; perform('restore') }}>{$t('archive.undo')}</button>
      </div>
    {/if}
    {#if visible.length}
      <ul class="recent-list">
        {#each visible as card (card.sheet.meta.id)}
          {@const { row, sheet, theme } = card}
          <li class="recent-item">
            <button type="button" class="recent-open" disabled={busy}
              on:click={() => row.trashedAt || unavailable ? menu = row : run(() => openRecentCharacter(row.sheet))}>
              <span class="recent-portrait" style:background={theme.night}>
                {#if row.hasPortrait && !sheet.portrait}
                  <VisiblePreview>
                    {#key row.revision}
                      {#await readThumbnail(sheet.meta.id) then portrait}
                        <CharacterAvatar {theme} {portrait} />
                      {:catch}
                        <CharacterAvatar {theme} />
                      {/await}
                    {/key}
                  </VisiblePreview>
                {:else}
                  <CharacterAvatar {theme} portrait={sheet.portrait} />
                {/if}
              </span>
              <span class="recent-info">
                <span class="recent-name">{nameOf(sheet)}</span>
                <span class="recent-meta">{card.info}</span>
                {#if view !== 'recent' && card.time}
                  <small>{date.format(card.time)}</small>
                {/if}
                {#if row.recovered}<strong class="recent-warning">{$t('archive.recovered')}</strong>{/if}
                {#if card.missing}<strong class="recent-warning">{$t('missingContent.title')}</strong>{/if}
              </span>
            </button>
            <button type="button" class="more" aria-label={format($t('archive.manage'), { name: nameOf(sheet) })}
              aria-haspopup="dialog" disabled={busy} on:click={() => menu = row}>
              <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                {#each [5, 12, 19] as cx}<circle {cx} cy="12" r="2" />{/each}
              </svg>
            </button>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="empty">{query ? $t('common.noOptions') : $t('archive.empty_' + view)}</p>
    {/if}
  </section>
{/if}

{#if menu}
  <Modal title={nameOf(menu.sheet)} on:close={() => menu = null}>
    <div class="actions">
      {#if !unavailable}
        {#if menu.trashedAt}
          <button class="btn btn-accent" on:click={() => perform('restore')}>{$t('archive.restore')}</button>
        {:else}
          <button class="btn" on:click={() => perform('duplicate')}>{$t('archive.duplicate')}</button>
          {#if view === 'recent'}<button class="btn" on:click={() => perform('hide')}>{$t('archive.hide')}</button>{/if}
        {/if}
      {/if}
      <button class="btn" on:click={() => perform('export')}>{$t('header.exportJson')}</button>
      {#if !unavailable}
        <button class="btn btn-danger" on:click={() => perform(menu.trashedAt ? 'delete' : 'trash')}>
          {$t(menu.trashedAt ? 'archive.delete' : 'archive.trashAction')}
        </button>
      {/if}
    </div>
  </Modal>
{/if}
{#if collision}
  <Modal title={$t('archive.exists')} on:close={() => decide('cancel')}>
    <p>{format($t('archive.sameId'), { local: nameOf(collision.record.sheet), file: nameOf(collision.sheet) })}</p>
    <div class="actions">
      <button class="btn btn-accent" on:click={() => decide('copy')}>{$t('archive.asCopy')}</button>
      <button class="btn btn-danger" on:click={() => decide('replace')}>{$t('archive.replace')}</button>
      <button class="btn" on:click={() => decide('cancel')}>{$t('common.cancel')}</button>
    </div>
  </Modal>
{/if}
{#if backup}
  <Modal title={$t('archive.backupTitle')} on:close={() => backup = false}>
    <p>{format($t('archive.backupHint'), { count: $archiveRows.length })}</p>
    <div class="actions">
      <button class="btn btn-accent" on:click={download}>{$t('archive.exportBackup')}</button>
      <button class="btn" on:click={pick}>{$t('archive.importBackup')}</button>
    </div>
  </Modal>
{/if}

<style>
  .recent-panel { margin-top: clamp(24px, 3.2vw, 42px); }
  header, .tools, .undo { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  h2 { margin: 0; font: 700 23px/1.25 var(--font-title); }
  .backup, .more { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 44px; background: none; border: 0; color: var(--ink); cursor: pointer; font: 600 14px var(--font-body); }
  .more { width: 44px; border-radius: 50%; padding: 0; }
  .more:hover { background: var(--surface-2); }
  .tools { margin-top: 10px; }
  .tabs { display: flex; flex-wrap: wrap; gap: 4px; background: var(--surface-2); padding: 4px; border-radius: var(--radius); }
  .tabs button { flex: auto; display: flex; align-items: center; justify-content: center; gap: 5px; background: transparent; padding: 8px 14px; min-height: 41px; border: none; border-radius: var(--radius-sm); font: 600 14px var(--font-body); color: var(--text-muted); cursor: pointer; }
  .tabs button[aria-pressed=true] { color: var(--ink); background: var(--surface); box-shadow: var(--shadow); }
  .tabs small { font-size: 12px; font-variant-numeric: tabular-nums; }
  input[type=search] { width: min(320px, 100%); min-height: 44px; padding: 8px 12px; }
  .recent-item:has(.recent-open:hover) { border-color: var(--accent); box-shadow: var(--shadow); }
  .recent-list { list-style: none; margin: 16px 0 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .recent-item {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    padding-right: 8px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
  }
  .recent-item:only-child { grid-column: 1 / -1; }
  .recent-open { border: 0; border-radius: var(--radius); background: transparent; cursor: pointer; }
  .recent-open {
    display: flex;
    align-items: center;
    gap: 14px;
    height: 100%;
    padding: 14px 16px;
    color: var(--text);
    text-align: left;
    font: 400 14px/1.4 var(--font-body);
  }
  .recent-portrait { flex: none; width: 48px; height: 48px; border-radius: 50%; }
  .recent-info { display: grid; gap: 3px; overflow-wrap: anywhere; }
  .recent-name { font: 700 18px/1.3 var(--font-title); }
  .recent-meta { color: var(--text-muted); }
  .recent-warning { color: color-mix(in srgb, var(--warning) 55%, var(--text)); }
  .recent-info { min-width: 0; }
  .actions { display: grid; gap: 10px; margin-top: 12px; }
  .actions .btn { min-height: 46px; }
  .empty, p { line-height: 1.5; color: var(--text-muted); }
  .empty { text-align: center; padding: 20px; }
  .notice, .undo { padding: 10px 14px; background: var(--surface); border-radius: var(--radius); margin-top: 14px; overflow-wrap: anywhere; }
  .notice { border-left: 4px solid var(--warning); }
  @media (max-width: 760px) {
    .tabs, input[type=search] { width: 100%; }
    .tabs button { padding: 6px; font-size: 13px; }
    .recent-list { grid-template-columns: 1fr; gap: 10px; }
    .recent-open { padding: 12px; gap: 10px; }
    .recent-name { font-size: 17px; }
    h2 { font-size: 19px; }
  }
</style>
