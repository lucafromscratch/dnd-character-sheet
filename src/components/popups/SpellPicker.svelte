<script>
  import { createEventDispatcher, onMount } from 'svelte'
  import { t, className } from '../../i18n/index.js'
  import { loadSpells, SPELL_LIST_IDS } from '../../lib/dataAccess.js'
  import { normalizeSearch } from '../ui/selection.js'
  import CatalogPicker from '../ui/CatalogPicker.svelte'
  import Choice from '../ui/Choice.svelte'

  // Elenco degli incantesimi del manuale: si toccano per aggiungerli alla scheda.
  export let owned = []        // catalogId già presenti sulla scheda
  export let classIds = []     // classi incantatrici del personaggio (filtro iniziale)

  const dispatch = createEventDispatcher()
  let spells = []
  let query = ''
  let level = 'all'
  let classFilter = classIds[0] ?? 'all'
  let added = new Set()

  onMount(async () => { spells = (await loadSpells()).map(spell => ({ ...spell, kind: 'spell' })) })

  $: q = normalizeSearch(query)
  $: results = spells.filter((s) =>
    (classFilter === 'all' || s.classes.includes(classFilter)) && (level === 'all' || s.level === Number(level)) && (!q || normalizeSearch(s.name).includes(q)))

  $: known = new Set([...owned, ...added].map(id => 'spell:' + id))
  const add = (s) => {
    if (known.has('spell:' + s.id)) return
    added = new Set([...added, s.id])
    dispatch('add', s)
  }
  const sub = (s) => [s.level === 0 ? $t('spells.cantrip') : `${s.level}°`, s.school, s.concentration ? $t('wizard.concentration') : '', s.ritual ? $t('wizard.ritual') : ''].filter(Boolean).join(' · ')
  $: addedNames = spells.filter(s => added.has(s.id)).map(s => s.name)
  $: count = added.size
</script>

<CatalogPicker title={$t('spells.pickerTitle')} placeholder={$t('wizard.searchSpells')}
  bind:query {results} {addedNames} {count} owned={known} describe={sub} loading={!spells.length}
  on:add={event => add(event.detail)} on:close>
  <Choice compact showLabel label={$t('wizard.spellLevel')} value={level}
    options={[{ value: 'all', label: $t('wizard.allLevels') }, { value: '0', label: $t('spells.cantrip') }, ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({ value: String(n), label: `${n}°` }))]}
    on:change={(e) => level = e.detail} />
  <Choice compact showLabel label={$t('spells.classFilter')} value={classFilter}
    options={[{ value: 'all', label: $t('wizard.allLevels') }, ...SPELL_LIST_IDS.map(id => ({ value: id, label: className(id) }))]}
    on:change={event => classFilter = event.detail} />
</CatalogPicker>
