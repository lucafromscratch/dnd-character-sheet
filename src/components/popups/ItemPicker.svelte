<script>
  import { createEventDispatcher } from 'svelte'
  import { t, format, locale } from '../../i18n/index.js'
  import { WEAPONS, ARMORS, TOOLS, GEAR } from '../../lib/dataAccess.js'
  import { normalizeSearch } from '../ui/selection.js'
  import CatalogPicker from '../ui/CatalogPicker.svelte'
  import Choice from '../ui/Choice.svelte'

  // Catalogo equipaggiamento del manuale: si tocca un oggetto per aggiungerlo.
  export let kinds = ['weapon', 'armor', 'tool', 'gear']
  export let title = ''

  const dispatch = createEventDispatcher()
  const SOURCES = { weapon: WEAPONS, armor: ARMORS, tool: TOOLS, gear: GEAR }
  let query = ''
  let kind = kinds.length > 1 ? 'all' : kinds[0]
  let added = new Map()

  const coin = (c) => (c ? `${c.amount} ${$t(`inventory.coin.${c.coin}`)}` : '')
  const hint = (item) => [item.damage && `${item.damage} ${item.damageType}`, item.ac && format($t(item.ac.bonus ? 'inventory.acBonus' : 'inventory.acBase'), { value: item.ac.bonus || item.ac.base }), coin(item.cost), item.weight != null && `${new Intl.NumberFormat($locale, { maximumFractionDigits: 1 }).format(item.weight)} kg`].filter(Boolean).join(' · ')

  $: all = kinds.flatMap((k) => SOURCES[k].map((item) => ({ ...item, kind: k })))
  $: q = normalizeSearch(query)
  $: results = all.filter((i) => (kind === 'all' || i.kind === kind) && (!q || normalizeSearch(i.name).includes(q)))

  const add = (item) => {
    const id = `${item.kind}:${item.id}`
    added = new Map(added).set(id, (added.get(id) ?? 0) + 1)
    dispatch('add', item)
  }
  $: addedNames = all.flatMap(item => {
    const n = added.get(`${item.kind}:${item.id}`)
    return n ? [n > 1 ? item.name + ' × ' + n : item.name] : []
  })
  $: count = [...added.values()].reduce((sum, n) => sum + n, 0)
</script>

<CatalogPicker title={title || $t('inventory.pickerTitle')} placeholder={$t('inventory.searchCatalog')}
  bind:query {results} {addedNames} {count} owned={added} describe={hint} repeatable filtered={kinds.length > 1}
  on:add={event => add(event.detail)} on:close>
  <Choice compact showLabel label={$t('inventory.kind')} value={kind}
    options={[{ value: 'all', label: $t('wizard.allLevels') }, ...kinds.map(k => ({ value: k, label: $t(`inventory.kinds.${k}`) }))]}
    on:change={event => kind = event.detail} />
</CatalogPicker>
