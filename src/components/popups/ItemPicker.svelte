<script>
  import { createEventDispatcher } from 'svelte'
  import { t, format, locale } from '../../i18n/index.js'
  import { WEAPONS, ARMORS, TOOLS, GEAR } from '../../lib/dataAccess.js'
  import Modal from '../ui/Modal.svelte'
  import Choice from '../wizard/Choice.svelte'

  // Catalogo equipaggiamento del manuale: si tocca un oggetto per aggiungerlo.
  export let kinds = ['weapon', 'armor', 'tool', 'gear']
  export let title = ''

  const dispatch = createEventDispatcher()
  const SOURCES = { weapon: WEAPONS, armor: ARMORS, tool: TOOLS, gear: GEAR }
  const LIMIT = 60
  let query = ''
  let kind = kinds.length > 1 ? 'all' : kinds[0]
  let limit = LIMIT
  let added = new Set()

  const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const coin = (c) => (c ? `${c.amount} ${$t(`inventory.coin.${c.coin}`)}` : '')
  const hint = (item) => [item.damage && `${item.damage} ${item.damageType}`, item.ac && format($t(item.ac.bonus ? 'inventory.acBonus' : 'inventory.acBase'), { value: item.ac.bonus || item.ac.base }), coin(item.cost), item.weight != null && `${new Intl.NumberFormat($locale, { maximumFractionDigits: 1 }).format(item.weight)} kg`].filter(Boolean).join(' · ')

  $: all = kinds.flatMap((k) => SOURCES[k].map((item) => ({ ...item, kind: k })))
  $: q = norm(query)
  $: results = all.filter((i) => (kind === 'all' || i.kind === kind) && (!q || norm(i.name).includes(q)))
  $: visible = results.slice(0, limit)
  $: query, kind, (limit = LIMIT)

  const add = (item) => {
    added = new Set([...added, `${item.kind}:${item.id}`])
    dispatch('add', item)
  }
</script>

<Modal wide title={title || $t('inventory.pickerTitle')} on:close={() => dispatch('close')}>
  <div class="picker">
    <input type="search" bind:value={query} placeholder={$t('inventory.searchCatalog')} aria-label={$t('inventory.searchCatalog')} />
    {#if kinds.length > 1}
      <Choice compact label={$t('inventory.kind')} value={kind}
        options={[{ value: 'all', label: $t('wizard.allLevels') }, ...kinds.map((k) => ({ value: k, label: $t(`inventory.kinds.${k}`) }))]} on:change={(e) => kind = e.detail} />
    {/if}
    <ul>
      {#each visible as item (item.kind + item.id)}
        <li>
          <button type="button" class="row" class:owned={added.has(`${item.kind}:${item.id}`)} on:click={() => add(item)}>
            <span class="name">{item.name}</span><span class="meta">{hint(item)}</span>
            <span class="state" aria-hidden="true">{added.has(`${item.kind}:${item.id}`) ? '✓' : '+'}</span>
          </button>
        </li>
      {/each}
    </ul>
    {#if results.length > visible.length}
      <button type="button" class="btn" on:click={() => limit += LIMIT}>{format($t('reference.more'), { count: results.length - visible.length })}</button>
    {:else if !results.length}<p class="note">{$t('reference.empty')}</p>{/if}
  </div>
  <div class="footer"><button type="button" class="btn btn-accent" on:click={() => dispatch('close')}>{$t('spells.pickerDone')}</button></div>
</Modal>

<style>
  .picker { display: grid; gap: 10px; }
  input[type=search] { width: 100%; min-height: 46px; font-size: 16px; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
  .row { display: grid; grid-template-columns: 1fr auto; grid-template-areas: 'n s' 'm s'; align-items: center; width: 100%; min-height: 54px; padding: 6px 12px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); color: var(--text); font: inherit; text-align: left; cursor: pointer; }
  .row:hover { border-color: var(--accent); }
  .row.owned { border-color: var(--accent); background: var(--selected-bg); box-shadow: inset 0 0 0 1px var(--accent); }
  .row.owned .name { color: var(--accent); }
  .name { grid-area: n; font-weight: 600; }
  .meta { grid-area: m; color: var(--text-muted); font-size: 12px; }
  .state { grid-area: s; width: 32px; height: 32px; display: grid; place-items: center; border-radius: 50%; background: var(--surface-2); color: var(--accent); font-weight: 700; }
  .note { text-align: center; color: var(--text-muted); }
  .footer { position: sticky; bottom: 0; margin: 12px -4px 0; padding: 10px 4px calc(6px + env(safe-area-inset-bottom, 0px)); background: var(--surface); border-top: 1px solid var(--border); }
  .footer .btn { width: 100%; min-height: 50px; }
</style>
