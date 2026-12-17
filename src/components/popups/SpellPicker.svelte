<script>
  import { createEventDispatcher, onMount } from 'svelte'
  import { t, format, className } from '../../i18n/index.js'
  import { loadSpells, SPELL_LIST_IDS } from '../../lib/dataAccess.js'
  import Modal from '../ui/Modal.svelte'
  import Choice from '../wizard/Choice.svelte'

  // Elenco degli incantesimi del manuale: si toccano per aggiungerli alla scheda.
  export let owned = []        // catalogId già presenti sulla scheda
  export let classIds = []     // classi incantatrici del personaggio (filtro iniziale)

  const dispatch = createEventDispatcher()
  const LIMIT = 60
  let spells = []
  let query = ''
  let level = 'all'
  let classFilter = classIds[0] ?? 'all'
  let limit = LIMIT
  let added = new Set()

  onMount(async () => { spells = await loadSpells() })

  const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  $: q = norm(query)
  $: results = spells.filter((s) =>
    (classFilter === 'all' || s.classes.includes(classFilter)) && (level === 'all' || s.level === Number(level)) && (!q || norm(s.name).includes(q)))
  $: visible = results.slice(0, limit)
  $: query, level, classFilter, (limit = LIMIT)

  const isOwned = (s) => owned.includes(s.id) || added.has(s.id)
  const add = (s) => {
    if (isOwned(s)) return
    added = new Set([...added, s.id])
    dispatch('add', s)
  }
  const sub = (s) => [s.level === 0 ? $t('spells.cantrip') : `${s.level}°`, s.school, s.concentration ? $t('wizard.concentration') : '', s.ritual ? $t('wizard.ritual') : ''].filter(Boolean).join(' · ')
</script>

<Modal wide title={$t('spells.pickerTitle')} on:close={() => dispatch('close')}>
  <div class="picker">
    <input type="search" bind:value={query} placeholder={$t('wizard.searchSpells')} aria-label={$t('wizard.searchSpells')} />
    <Choice compact label={$t('wizard.spellLevel')} value={level}
      options={[{ value: 'all', label: $t('wizard.allLevels') }, { value: '0', label: $t('spells.cantrip') }, ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({ value: String(n), label: `${n}°` }))]}
      on:change={(e) => level = e.detail} />
    <label class="class-filter"><span>{$t('spells.classFilter')}</span>
      <select bind:value={classFilter}>
        <option value="all">{$t('wizard.allLevels')}</option>
        {#each SPELL_LIST_IDS as id}<option value={id}>{className(id)}</option>{/each}
      </select>
    </label>
    {#if !spells.length}<p class="note" role="status">{$t('wizard.spellsLoading')}</p>{/if}
    <ul>
      {#each visible as s (s.id)}
        <li>
          <button type="button" class="row" class:owned={isOwned(s)} disabled={isOwned(s)} on:click={() => add(s)}>
            <span class="name">{s.name}</span><span class="meta">{sub(s)}</span>
            <span class="state" aria-hidden="true">{isOwned(s) ? '✓' : '+'}</span>
          </button>
        </li>
      {/each}
    </ul>
    {#if results.length > visible.length}
      <button type="button" class="btn" on:click={() => limit += LIMIT}>{format($t('reference.more'), { count: results.length - visible.length })}</button>
    {:else if spells.length && !results.length}<p class="note">{$t('reference.empty')}</p>{/if}
  </div>
  <div class="footer"><button type="button" class="btn btn-accent" on:click={() => dispatch('close')}>{$t('spells.pickerDone')}</button></div>
</Modal>

<style>
  .picker { display: grid; gap: 10px; }
  input[type=search] { width: 100%; min-height: 46px; font-size: 16px; }
  .class-filter { display: flex; align-items: center; gap: 10px; font-size: 13px; color: var(--text-muted); }
  .class-filter select { flex: 1; min-height: 44px; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
  .row { display: grid; grid-template-columns: 1fr auto; grid-template-areas: 'n s' 'm s'; align-items: center; width: 100%; min-height: 54px; padding: 6px 12px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); color: var(--text); font: inherit; text-align: left; cursor: pointer; }
  .row:hover:not(:disabled) { border-color: var(--accent); }
  .row.owned { border-color: var(--accent); background: var(--selected-bg); box-shadow: inset 0 0 0 1px var(--accent); }
  .row.owned .name { color: var(--accent); }
  .name { grid-area: n; font-weight: 600; }
  .meta { grid-area: m; color: var(--text-muted); font-size: 12px; }
  .state { grid-area: s; width: 32px; height: 32px; display: grid; place-items: center; border-radius: 50%; background: var(--surface-2); color: var(--accent); font-weight: 700; }
  .note { text-align: center; color: var(--text-muted); }
  .footer { position: sticky; bottom: 0; margin: 12px -4px 0; padding: 10px 4px calc(6px + env(safe-area-inset-bottom, 0px)); background: var(--surface); border-top: 1px solid var(--border); }
  .footer .btn { width: 100%; min-height: 50px; }
</style>
