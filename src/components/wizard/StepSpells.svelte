<script>
  import { t, format, abilityName } from '../../i18n/index.js'
  import { getSpellRequirements, spellOptions } from '../../lib/characterBuilder.js'
  import SpellChoices from './SpellChoices.svelte'

  export let draft
  export let spells = []

  $: req = getSpellRequirements(draft)
  $: pool = spellOptions(draft, spells)
  const setSpells = (key, ids) => { draft = { ...draft, spells: { ...draft.spells, [key]: ids } } }
</script>

<div class="step">
  {#if !req}
    <p>{$t('wizard.noSpells')}</p>
  {:else if !spells.length}
    <p role="status">{$t('wizard.spellsLoading')}</p>
  {:else}
    <p>{format($t('wizard.spellsIntro'), { ability: abilityName(req.ability) })}</p>
    {#if req.cantrips > 0}
      <SpellChoices title={$t('wizard.cantrips')} issue="cantrips" max={req.cantrips}
        options={pool.cantrips} value={draft.spells.cantrips}
        on:change={event => setSpells('cantrips', event.detail)} on:manualLookup />
    {/if}
    {#if req.prepared > 0}
      <SpellChoices title={$t('wizard.preparedSpells')} issue="prepared" max={req.prepared}
        options={pool.leveled} value={draft.spells.prepared}
        on:change={event => setSpells('prepared', event.detail)} on:manualLookup />
    {/if}
  {/if}
</div>

<style>
  .step { display: grid; gap: 16px; }
  p { margin: 0; color: var(--text-muted); font-size: 14px; line-height: 1.5; }
</style>
