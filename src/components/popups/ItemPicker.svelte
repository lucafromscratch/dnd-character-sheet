<script>
  import { createEventDispatcher } from 'svelte'
  import { t, format, locale } from '../../i18n/index.js'
  import { books } from '../../lib/dataAccess.js'
  import { customLibrary } from '../../stores/customLibrary.js'
  import { catalogChoices, customChoices, selectChoice } from '../../lib/catalogChoices.js'
  import { suggestedPrice } from '../../lib/currency.js'
  import SourceFilter from '../ui/SourceFilter.svelte'
  import { normalizeSearch } from '../ui/selection.js'
  import CatalogPicker from '../ui/CatalogPicker.svelte'
  import Choice from '../ui/Choice.svelte'

  // Catalogo equipaggiamento del manuale: si tocca un oggetto per aggiungerlo.
  export let kinds = ['weapon', 'armor', 'tool', 'gear']
  export let title = ''
  export let buying = false

  const dispatch = createEventDispatcher()
  let source = ''
  let query = ''
  let kind = kinds.length > 1 ? 'all' : kinds[0]
  let added = new Map()

  function hint(item) {
    const ac = item.ac ?? item.armor?.ac
    const damage = item.damage ?? item.damageDice
    return [
      damage && `${damage} ${item.damageType}`,
      ac && format($t(ac.bonus != null ? 'inventory.acBonus' : 'inventory.acBase'), { value: ac.bonus ?? ac.base }),
      item.bundle > 1 && '×' + item.bundle,
      suggestedPrice(item.cost) ? `${item.cost.amount} ${$t('inventory.coin.' + item.cost.coin)}` : buying && $t('inventory.customPrice'),
      item.weight != null && `${new Intl.NumberFormat($locale).format(item.weight * (item.bundle ?? 1))} kg`,
    ].filter(Boolean).join(' · ')
  }

  $: custom = customChoices($customLibrary, ['weapons', 'items']).filter(row => kinds.includes(row.kind))
  $: all = [...kinds.flatMap(catalogChoices), ...custom]
  $: hasSources = books.length > 1 || !!custom.length
  $: q = normalizeSearch(query)
  $: results = all.filter((i) => (!source || i.sources.some(s => s.id === source)) && (kind === 'all' || i.kind === kind) && (!q || normalizeSearch(i.name).includes(q)))

  const add = (item) => {
    if (buying) return dispatch('add', selectChoice(item, source))
    const id = `${item.kind}:${item.id}`
    added = new Map(added).set(id, (added.get(id) ?? 0) + 1)
    dispatch('add', selectChoice(item, source))
  }
  $: addedNames = all.flatMap(item => {
    const n = added.get(`${item.kind}:${item.id}`)
    return n ? [n > 1 ? item.name + ' × ' + n : item.name] : []
  })
  $: count = [...added.values()].reduce((sum, n) => sum + n, 0)
</script>

<CatalogPicker title={title || $t(buying ? 'inventory.shopTitle' : 'inventory.pickerTitle')} placeholder={$t('inventory.searchCatalog')}
  chooseOne={buying}
  bind:query {results} {addedNames} {count} owned={added} describe={hint} repeatable filtered={kinds.length > 1 || hasSources}
  on:add={event => add(event.detail)} on:close>
  <SourceFilter bind:source custom={!!custom.length} />
  {#if kinds.length > 1}
  <Choice compact showLabel label={$t('inventory.kind')} value={kind}
    options={[{ value: 'all', label: $t('wizard.allLevels') }, ...kinds.map(k => ({ value: k, label: $t(`inventory.kinds.${k}`) }))]}
    on:change={event => kind = event.detail} />
  {/if}
</CatalogPicker>
