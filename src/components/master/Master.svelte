<script>
  import { onMount } from 'svelte'
  import { t, format } from '../../i18n/index.js'
  import { askConfirm, showNotice } from '../../stores/dialog.js'
  import { newGrid, rows, cellName } from '../../lib/battleGrid.js'
  import { suggestedSize } from '../../lib/mapEditor.js'
  import { fitBackground } from '../../lib/mapImage.js'
  import { masterOverview, mapForCard, saveMap, deleteMap, MapConflict, encounters, monsters } from '../../lib/mapLibrary.js'
  import { bestiary } from '../../lib/creatures.js'
  import { openLinkedEncounter } from '../../lib/tableSheet.js'
  import { newEncounter } from '../../lib/encounter.js'
  import { formatMod } from '../../lib/dndCalc.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { formatDistance } from '../../lib/distance.js'
  import Modal from '../ui/Modal.svelte'
  import CreatureForm from './CreatureForm.svelte'
  import Encounter from './Encounter.svelte'
  import RuleIcon from '../ui/RuleIcon.svelte'
  import MapArt from '../ui/MapArt.svelte'
  import MapPreview from '../ui/MapPreview.svelte'
  import MapEditor from './MapEditor.svelte'
  import ImportImage from './ImportImage.svelte'
  import MasterBackup from './MasterBackup.svelte'
  import DraftList from '../DraftList.svelte'
  import { gridSchema } from '../../lib/masterBackup.js'

  export let close
  let library = []
  let draft
  let loading = true
  let failed = false
  let busy = false
  let tab = 'maps'
  let sessions = []
  let custom = []
  let search = ''
  let session
  let creature
  let setup = false
  let backup = false
  let selectedMap = ''
  let title = ''
  $: catalog = [...custom, ...bestiary($t)]
  const blank = newGrid(16, 12)
  $: template = library.find(r => r.id === selectedMap)

  const sample = newGrid(16, 10)
  const symbols = { '#': 'wall', '*': 'grass', '~': 'water', '=': 'stone', '+': 'door', ':': 'rough' }
  const plan = [
    '******~~~*******',
    '**::**~~*######*',
    '**::**~~*#====#*',
    '****~~~**#====#*',
    '**  ===  +====#*',
    '*   ===  #====#*',
    '** **~~~*##==##*',
    '*****~~~**  :***',
    '***~~~****  ****',
    '***~~***** *****',
  ]
  sample.actor = 82
  plan.join('').split('').forEach((symbol, i) => {
    if (symbols[symbol]) sample.tiles[i] = symbols[symbol]
  })

  async function refresh() {
    failed = false
    loading = true
    try { [library, sessions, custom] = await masterOverview() }
    catch { failed = true }
    finally { loading = false }
  }
  onMount(() => { refresh() })

  function open(grid, name, original = null, restored = null) {
    draft = { grid, name, original, restored }
    window.scrollTo({ top: 0 })
  }
  function resumeMap(row) {
    const { grid, name, original } = row.value
    const result = gridSchema.safeParse(grid)
    if (!result.success || typeof name !== 'string' ||
        (original && (typeof original.id !== 'string' || typeof original.revision !== 'string'))) {
      return showNotice($t('drafts.invalid'))
    }
    open(result.data, name, original, row)
  }
  function importImage(image, name) {
    const { width, height } = suggestedSize(image.ratio)
    open({ ...newGrid(width, height), background: fitBackground(image, width, height) }, name)
  }
  function back() {
    draft = null
    session = null
    window.scrollTo({ top: 0 })
    refresh()
  }
  function prepare(id = '') {
    selectedMap = id
    title = library.find(r => r.id === id)?.grid.name ?? $t('encounter.untitled')
    setup = true
  }
  async function createSession() {
    const grid = template ? (await mapForCard(template)).grid : blank
    openSession(await encounters.save(newEncounter(title, grid)))
  }
  function openSession(record) {
    session = record
    tab = 'sessions'
    setup = false
    window.scrollTo({ top: 0 })
  }
  function resume({ id }) {
    return write(async () => {
      const latest = await openLinkedEncounter(id)
      if (!latest) throw new MapConflict()
      openSession(latest)
    })
  }
  async function write(operation) {
    if (busy) return false
    busy = true
    try {
      await operation()
      return true
    } catch (error) {
      await showNotice(error instanceof MapConflict ? $t('encounter.conflict') : $t('master.failed'))
      return false
    } finally {
      busy = false
      if (!session) refresh()
    }
  }
  function saveCreature(value) {
    return write(() => monsters.save(value, creature.id && !creature.builtin ? creature : null))
  }
  async function remove(collection, record, name) {
    if (await askConfirm(format($t('encounter.delete'), { name }), { confirmLabel: $t('common.delete') }))
      await write(() => collection.remove(record))
  }
  async function manage(record, action) {
    const name = record.grid.name
    if (action === 'delete' && !await askConfirm(format($t('master.delete'), { name }), { confirmLabel: $t('common.delete') })) return
    busy = true
    try {
      if (action === 'delete') await deleteMap(record)
      else {
        const full = await mapForCard(record)
        if (action === 'edit') open(full.grid, name, full)
        else await saveMap({ ...full.grid, name: format($t('archive.copyName'), { name: name.slice(0, 70) }) })
      }
    } catch (error) {
      await showNotice(error instanceof MapConflict ? $t('master.changed') : $t('master.failed'))
    } finally {
      busy = false
      if (!draft) refresh()
    }
  }
</script>

{#if session}
  <Encounter record={session} {catalog} close={back} />
{:else if draft}
  <MapEditor {...draft} close={back} />
{:else}
  <div class="master">
    <header>
      <button class="back" on:click={close}>← {$t('master.characters')}</button>
      <h1><RuleIcon type="crown" size={25} /> {$t('master.title')}</h1>
    </header>
    <section>
      <nav aria-label={$t('master.title')}>
        {#each ['maps', 'sessions', 'monsters'] as key}
          <button class="btn keep-label" aria-pressed={tab === key} on:click={() => tab = key}>
            <RuleIcon type={key === 'maps' ? 'map' : key === 'sessions' ? 'class' : 'skull'} size={18}/>
            {$t('encounter.' + key)}
          </button>
        {/each}
        <button class="btn keep-label backup" disabled={busy || failed || loading} aria-label={$t('master.backup')}
          aria-haspopup="dialog" on:click={() => backup = true}>
          <RuleIcon type="archive" size={18}/>{$t('archive.backup')}
        </button>
      </nav>
      {#if tab === 'maps'}
      <div class="heading">
        <h2>{$t('master.maps')}</h2>
        <div class="actions">
          <button class="btn btn-accent keep-label" disabled={busy || failed} on:click={() => open(newGrid(20, 14), $t('master.untitled'))}>
            <RuleIcon type="map" size={19} /> {$t('master.new')}
          </button>
          <ImportImage choose={importImage} bind:busy />
        </div>
      </div>
      <p>{$t('master.libraryHint')}</p>
      <DraftList kind="map" disabled={busy || failed} resume={resumeMap} />
      {:else if tab === 'sessions'}
        <div class="heading">
          <h2>{$t('encounter.sessions')}</h2>
          <button class="btn btn-accent keep-label" disabled={busy || failed || loading} on:click={() => prepare()}>
            <RuleIcon type="class" size={18}/> {$t('encounter.new')}
          </button>
        </div>
        <p>{$t('encounter.local')}</p>
      {:else}
        <div class="heading">
          <h2>{$t('encounter.bestiary')}</h2>
          <button class="btn btn-accent keep-label" disabled={busy || failed} on:click={() => creature = {}}>
            <RuleIcon type="skull" size={18}/> {$t('encounter.create')}
          </button>
        </div>
        <p>{$t('encounter.bestiaryHint')}</p>
        <input type="search" bind:value={search} placeholder={$t('encounter.search')} aria-label={$t('encounter.search')}/>
      {/if}
      {#if loading}
        <p role="status">{$t('master.loading')}</p>
      {:else if failed}
        <p role="alert">{$t('master.failed')} <button class="btn" on:click={refresh}>{$t('common.retry')}</button></p>
      {:else if tab === 'sessions'}
        <div class="cards">
          {#each sessions as record (record.id)}
            <article>
              <button class="preview" disabled={busy} on:click={() => resume(record)}>
                <span class="frame"><MapPreview card={record} /></span>
                <strong>{record.name}<RuleIcon type="arrowRight" size={20} /></strong>
                <small>{record.count} {$t('encounter.participants')} ·
                  {record.finished ? $t('encounter.ended') : record.round ? $t('encounter.round') + ' ' + record.round + ' · ' + record.active : $t('encounter.setup')}
                </small>
              </button>
              <div class="actions">
                <button class="btn" disabled={busy} on:click={() => resume(record)}>{record.finished ? $t('encounter.view') : $t('encounter.resume')}</button>
                <button class="btn btn-danger" disabled={busy} on:click={() => remove(encounters, record, record.name)}>{$t('common.delete')}</button>
              </div>
            </article>
          {:else}
            <article><h3>{$t('encounter.empty')}</h3><p>{$t('encounter.emptyHint')}</p></article>
          {/each}
        </div>
      {:else if tab === 'monsters'}
        <div class="cards">
          {#each catalog.filter(r => r.creature.name.toLowerCase().includes(search.trim().toLowerCase())) as record (record.id)}
            {@const c = record.creature}
            <article class="monster">
              <small>{record.builtin ? 'SRD 5.2.1' : $t('encounter.custom')} · {$t('encounter.' + c.size)}</small>
              <strong>{c.name}<RuleIcon type="skull" size={20}/></strong>
              <div class="stats">
                <span>{$t('encounter.ac')} {c.ac}</span><span>{c.maxHp} {$t('encounter.hp')}</span>
                <span>{formatDistance(c.speed, $distanceUnit)}</span><span>{$t('encounter.init')} {formatMod(c.bonus)}</span>
              </div>
              {#each c.attacks as attack}
                <small>{attack.name} {formatMod(attack.hit)} · {attack.damage}</small>
              {/each}
              <div class="actions">
                <button class="btn" on:click={() => creature = record}>{record.builtin ? $t('encounter.customize') : $t('common.edit')}</button>
                {#if !record.builtin}
                  <button class="btn btn-danger" disabled={busy} on:click={() => remove(monsters, record, c.name)}>{$t('common.delete')}</button>
                {/if}
              </div>
            </article>
          {:else}
            <p>{$t('encounter.noMatch')}</p>
          {/each}
        </div>
      {:else if !library.length}
        <div class="example">
          <div class="sample"><MapArt grid={sample} /></div>
          <div>
            <h3>{$t('master.empty')}</h3>
            <p>{$t('master.emptyHint')}</p>
            <button class="btn keep-label" disabled={busy} on:click={() => open(sample, $t('master.ford'))}>
              <RuleIcon type="edit" size={17} /> {$t('master.example')}
            </button>
          </div>
        </div>
      {:else}
        <div class="cards">
          {#each library as record (record.id)}
            {@const grid = record.grid}
            <article>
              <button class="preview" disabled={busy} on:click={() => manage(record, 'edit')}>
                <span class="frame"><MapPreview card={record} /></span>
                <strong>{grid.name} <RuleIcon type="edit" size={18} /></strong>
                <small>{grid.size} × {rows(grid)} · {$t('master.spawn')} {cellName(grid, grid.actor)}</small>
              </button>
              <button class="btn btn-accent launch keep-label" on:click={() => prepare(record.id)} disabled={busy}>
                <RuleIcon type="class" size={18}/> {$t('encounter.prepare')}
              </button>
              <div class="actions">
                <button class="btn" disabled={busy} on:click={() => manage(record, 'duplicate')}>{$t('archive.duplicate')}</button>
                <button class="btn btn-danger" disabled={busy} on:click={() => manage(record, 'delete')}>{$t('common.delete')}</button>
              </div>
            </article>
          {/each}
        </div>
      {/if}
    </section>
  </div>
  {#if backup}
    <MasterBackup counts={{ maps: library.length, encounters: sessions.length, monsters: custom.length }}
      close={() => backup = false} {refresh} />
  {/if}
  {#if setup}
    <Modal title={$t('encounter.new')} on:close={() => !busy && (setup = false)}>
      <form on:submit|preventDefault={() => write(createSession)}>
        <label>{$t('encounter.name')}<input bind:value={title} disabled={busy} maxlength="80" required /></label>
        <label>{$t('turn.map.short')}
          <select bind:value={selectedMap} disabled={busy}>
            <option value="">{$t('encounter.blank')}</option>
            {#each library as map}
              <option value={map.id}>{map.grid.name} · {map.grid.size} × {rows(map.grid)}</option>
            {/each}
          </select>
        </label>
        <span class="frame">
          {#if template}<MapPreview card={template} />{:else}<MapArt grid={blank} contain />{/if}
        </span>
        <button class="btn btn-accent" disabled={busy || !title.trim()}>{$t('encounter.prepare')}</button>
      </form>
    </Modal>
  {/if}
  {#if creature}
    <CreatureForm template initial={creature.creature} {busy} submit={saveCreature} close={() => creature = null} />
  {/if}
{/if}

<style>
  .master { min-height: 100dvh; background: color-mix(in srgb, var(--accent) 4%, var(--bg)); }
  header, .actions, .heading, h1, strong { display: flex; align-items: center; gap: 10px; }
  header { background: linear-gradient(110deg, #211844, #41306e); padding: 14px max(16px, 4vw);
    padding-top: max(14px, env(safe-area-inset-top)); color: #ffde9e; justify-content: space-between; }
  .back { border: 0; color: white; font: 600 15px var(--font-body); background: transparent; padding: 10px 0; cursor: pointer; }
  .back:hover { text-decoration: underline; }
  h1, h2, h3 { margin: 0; font-family: Georgia, serif; }
  h1 { font-size: 23px; }
  h2 { font-size: clamp(26px, 4vw, 36px); }
  h3 { font-size: 24px; }
  nav, .stats { display: flex; gap: 6px; flex-wrap: wrap; }
  nav { padding-bottom: 12px; margin-bottom: 22px; border-bottom: 1px solid var(--border); }
  nav button { background: transparent; border-color: transparent; font-size: 15px; }
  nav .backup { margin-left: auto; border-color: var(--border); }
  nav button[aria-pressed=true] { border-color: var(--accent); background: var(--selected-bg); color: var(--accent); }
  .launch { width: 100%; margin-bottom: 10px; }
  .stats { margin-block: 10px; font-size: 13px; }
  .stats span { background: var(--surface-2); padding: 5px 8px; border-radius: var(--radius-sm); }
  .monster { display: flex; flex-direction: column; overflow-wrap: anywhere; }
  .monster strong { margin-top: 5px; }
  .monster .actions { margin-top: auto; padding-top: 14px; }
  input[type=search] { margin-bottom: 18px; width: min(440px, 100%); }
  form, label { display: grid; min-width: 0; gap: 8px; }
  form { gap: 16px; }
  input, select { font-size: 16px; width: 100%; min-width: 0; }
  section { width: min(1120px, 100% - 32px); margin: 0 auto; padding: clamp(24px, 5vw, 56px) 0; }
  .heading, .actions { justify-content: space-between; flex-wrap: wrap; gap: 12px; }
  .heading { gap: 18px; }
  .actions :global(.btn) { flex: auto; padding-inline: 10px; letter-spacing: normal; }
  p, small { color: var(--text-muted); line-height: 1.5; }
  p { margin: 12px 0 24px; }
  .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr)); gap: 22px; }
  article, .example { border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: var(--shadow);
    overflow: hidden; background: var(--surface); padding: 14px; }
  .preview { cursor: pointer; padding: 0; display: block; width: 100%; background: none; border: 0;
    color: var(--text); text-align: left; font: inherit; margin-bottom: 16px; }
  .preview:hover { color: var(--accent); }
  .frame { display: block; background: #302c3c; border-radius: var(--radius-sm); aspect-ratio: 16 / 9; overflow: hidden; padding: 8px; }
  strong { margin: 14px 0 4px; justify-content: space-between; font-size: 19px; overflow-wrap: anywhere; }
  .example { display: grid; grid-template-columns: 2fr 3fr; align-items: center; gap: clamp(24px, 4vw, 52px);
    padding: clamp(20px, 4vw, 48px); }
  .sample { aspect-ratio: 16 / 10; box-shadow: 0 6px 20px #21184433; border-radius: 6px; overflow: hidden; }
  @media (max-width: 700px) {
    nav button { flex: 1; padding-inline: 5px; font-size: 13px; letter-spacing: normal; }
    nav :global(svg) { display: none; }
    .example { grid-template-columns: 1fr; }
    .heading .actions { width: 100%; gap: 6px; }
  }
</style>
