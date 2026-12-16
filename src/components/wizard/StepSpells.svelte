<script>
  import { createEventDispatcher } from 'svelte'
  import { t, format, abilityName } from '../../i18n/index.js'
  import { getSpellRequirements, spellOptions } from '../../lib/characterBuilder.js'
  import Multi from './Multi.svelte'
  import Section from './Section.svelte'
  import Choice from './Choice.svelte'

  export let draft
  export let spells = [] // catalogo, caricato in modo differito dal wizard

  const dispatch = createEventDispatcher()
  let query = ''
  let levelFilter = 'all'

  $: req = getSpellRequirements(draft)
  $: pool = spellOptions(draft, spells)
  $: norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  $: match = (s) => !query || norm(s.name).includes(norm(query))
  $: cantripOpts = pool.cantrips.filter(match).map((s) => ({ value: s.id, label: s.name, hint: s.school, reference: { type: 'spell', id: s.id } }))
  $: leveled = pool.leveled.filter((s) => match(s) && (levelFilter === 'all' || s.level === Number(levelFilter)))
  $: levelOpts = [...new Set(pool.leveled.map((s) => s.level))].sort((a, b) => a - b)
  $: preparedOpts = leveled.map((s) => ({
    value: s.id, label: s.name, hint: [`${s.level}°`, s.school, s.concentration ? $t('wizard.concentration') : '', s.ritual ? $t('wizard.ritual') : ''].filter(Boolean).join(' · '),
    reference: { type: 'spell', id: s.id },
  }))
</script>

<div class="step">
  {#if !req}
    <p class="empty">{$t('wizard.noSpells')}</p>
  {:else if !spells.length}
    <p class="empty" role="status">{$t('wizard.spellsLoading')}</p>
  {:else}
    <p class="intro">{format($t('wizard.spellsIntro'), { ability: abilityName(req.ability) })}</p>
    <input type="search" class="search" bind:value={query} placeholder={$t('wizard.searchSpells')} aria-label={$t('wizard.searchSpells')} />

    {#if req.cantrips > 0}
      <Section title={$t('wizard.cantrips')} count={`${draft.spells.cantrips.length}/${req.cantrips}`} done={draft.spells.cantrips.length === req.cantrips}>
        <Multi label={$t('wizard.cantrips')} options={cantripOpts} value={draft.spells.cantrips} max={req.cantrips}
          on:change={(e) => draft = { ...draft, spells: { ...draft.spells, cantrips: e.detail } }}
          on:manualLookup={(event) => dispatch('manualLookup', event.detail)} />
      </Section>
    {/if}

    {#if req.prepared > 0}
      <Section title={$t('wizard.preparedSpells')} count={`${draft.spells.prepared.length}/${req.prepared}`} done={draft.spells.prepared.length === req.prepared}
        >
        <Choice compact label={$t('wizard.spellLevel')} value={levelFilter}
          options={[{ value: 'all', label: $t('wizard.allLevels') }, ...levelOpts.map((l) => ({ value: String(l), label: `${l}°` }))]}
          on:change={(e) => levelFilter = e.detail} />
        <Multi label={$t('wizard.preparedSpells')} options={preparedOpts} value={draft.spells.prepared} max={req.prepared}
          on:change={(e) => draft = { ...draft, spells: { ...draft.spells, prepared: e.detail } }}
          on:manualLookup={(event) => dispatch('manualLookup', event.detail)} />
      </Section>
    {/if}
  {/if}
</div>

<style>
  .step { display: grid; gap: 14px; }
  .intro { margin: 0; color: var(--text-muted); font-size: 14px; line-height: 1.5; }
  .search { width: 100%; min-height: 46px; font-size: 16px; }
  .empty { text-align: center; color: var(--text-muted); padding: 24px 0; }
</style>
