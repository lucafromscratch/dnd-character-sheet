<script>
  import { createEventDispatcher } from 'svelte'
  import { t, format, skillName, abilityName } from '../../i18n/index.js'
  import { SPECIES, SKILLS, ORIGIN_FEATS, getClass, getTrait, getFeat } from '../../lib/dataAccess.js'
  import { grantItems } from '../../lib/speciesGrants.js'
  import { formatDistance } from '../../lib/distance.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { takenSkills } from '../../lib/characterBuilder.js'
  import Choice from './Choice.svelte'
  import Section from './Section.svelte'
  import FeatChoiceFields from './FeatChoiceFields.svelte'
  import ManualInfoButton from '../ui/ManualInfoButton.svelte'

  export let draft
  export let spells
  const dispatch = createEventDispatcher()

  $: species = SPECIES.find((s) => s.id === draft.speciesId)
  $: traits = (species?.traits ?? []).map(getTrait).filter((tr) => !tr.level || tr.level <= draft.level)
  $: automatic = traits.filter(tr => !tr.choice)
  $: choices = traits.filter(tr => tr.choice)
  $: taken = takenSkills(draft)

  $: spellsById = Object.fromEntries(spells.map(spell => [spell.id, spell]))

  const pickSpecies = (id) => {
    if (id === draft.speciesId) return
    draft = { ...draft, speciesId: id, speciesChoices: {}, speciesSpellChoices: {}, speciesSpellcastingAbility: '' }
  }
  const setChoice = (traitId, value) => { draft = { ...draft, speciesChoices: { ...draft.speciesChoices, [traitId]: value } } }
  const setFeat = (traitId, value) => {
    const featChoiceKey = `species:${traitId}`
    const featChoices = { ...(draft.featChoices ?? {}) }
    delete featChoices[featChoiceKey]
    draft = {
      ...draft,
      speciesChoices: { ...draft.speciesChoices, [traitId]: value },
      featChoices,
    }
  }
  const setFeatChoices = ({ selectionKey, selections }) => {
    draft = { ...draft, featChoices: { ...(draft.featChoices ?? {}), [selectionKey]: selections } }
  }
  const setSpellChoice = (traitId, value) => { draft = { ...draft, speciesSpellChoices: { ...draft.speciesSpellChoices, [traitId]: value } } }
  const abilityOptions = [
    { value: 'int', label: abilityName('int') },
    { value: 'wis', label: abilityName('wis') },
    { value: 'cha', label: abilityName('cha') },
  ]
  $: wizardCantrips = spells.filter((spell) => spell.level === 0 && spell.classes?.includes('wizard'))

  const skillOptions = (tr) => (tr.choice.options === 'any' ? SKILLS.map((s) => s.id) : tr.choice.options)
    .map((id) => ({ value: id, label: skillName(id), disabled: taken.has(id) && draft.speciesChoices[tr.id] !== id }))
</script>

<div class="step">
  <Choice collapsible issue="species" heading={$t('wizard.chooseSpecies')}
    label={$t('wizard.species')} value={draft.speciesId}
    options={SPECIES.map((s) => ({ value: s.id, label: s.name, hint: `${s.size} · ${formatDistance(s.speed, $distanceUnit)}`, reference: { type: 'species', id: s.id } }))}
    on:change={(e) => pickSpecies(e.detail)}
    on:manualLookup={(event) => dispatch('manualLookup', event.detail)}
  />

  {#if automatic.length}
    <Section title={$t('wizard.automatic')}>
      <div class="automatic">
        {#each automatic as tr (tr.id)}
          <div class="trait-row">
            <strong>{tr.range ? `${tr.name} · ${formatDistance(tr.range + ' m', $distanceUnit)}` : tr.name}</strong>
            <ManualInfoButton reference={{ type: 'trait', id: tr.id, range: tr.range }}
              label={format($t('wizard.consultManualEntry'), { name: tr.name })}
              on:manualLookup={(event) => dispatch('manualLookup', event.detail)} />
          </div>
        {/each}
      </div>
    </Section>
  {/if}

  {#if choices.length}
    <Section title={$t('wizard.choices')}>
      <div class="trait-list">
        {#each choices as tr (tr.id)}
          <article class="trait-card" data-issue={`trait:${tr.id}`}>
            <div class="trait-row">
              <strong>{tr.name}</strong>
              <ManualInfoButton reference={{ type: 'trait', id: tr.id, range: tr.range }}
                label={format($t('wizard.consultManualEntry'), { name: tr.name })}
                on:manualLookup={(event) => dispatch('manualLookup', event.detail)} />
            </div>
            {#if tr.choice.type === 'option'}
              <Choice compact collapsible label={tr.name} value={draft.speciesChoices[tr.id] ?? ''}
                options={tr.choice.options.map((o) => ({ value: o.id, label: o.name, reference: { type: 'traitOption', id: `${tr.id}__${o.id}` } }))}
                on:change={(e) => setChoice(tr.id, e.detail)}
                on:manualLookup={(event) => dispatch('manualLookup', event.detail)} />
              {@const chosen = tr.choice.options.find((o) => o.id === draft.speciesChoices[tr.id])}
              {#if chosen}
                <div class="trait-grants">
                  {#each grantItems(chosen, spellsById, { t: $t, format, unit: $distanceUnit, includeDescription: false }) as grant}
                    <div class="trait-grant">
                      <span>{grant.title}</span>
                      {#if grant.reference}
                        <ManualInfoButton reference={grant.reference}
                          label={format($t('wizard.consultManualEntry'), { name: grant.title })}
                          on:manualLookup={(event) => dispatch('manualLookup', event.detail)} />
                      {/if}
                    </div>
                  {/each}
                </div>
              {/if}
              {#if ['elf__elven_lineage', 'gnome__gnomish_lineage'].includes(tr.id)}
                <p class="trait-acquire">{$t('wizard.lineageSpellcastingAbilityHint')}</p>
                <Choice compact issue="speciesSpellcastingAbility" label={$t('wizard.lineageSpellcastingAbility')} value={draft.speciesSpellcastingAbility ?? ''}
                  options={abilityOptions} on:change={(e) => draft = { ...draft, speciesSpellcastingAbility: e.detail }} />
                {#if chosen?.spellChoice}
                  <p class="trait-acquire">{$t('wizard.elfCantrip')}</p>
                  <Choice compact collapsible issue={`speciesSpell:${tr.id}`} label={$t('wizard.elfCantrip')} value={draft.speciesSpellChoices?.[tr.id] ?? ''}
                    options={wizardCantrips.map((spell) => ({ value: spell.id, label: spell.name, reference: { type: 'spell', id: spell.id } }))}
                    on:change={(e) => setSpellChoice(tr.id, e.detail)}
                    on:manualLookup={(event) => dispatch('manualLookup', event.detail)} />
                {/if}
              {/if}
            {:else if tr.choice.type === 'skill'}
              <Choice compact collapsible label={tr.name} value={draft.speciesChoices[tr.id] ?? ''} options={skillOptions(tr)} on:change={(e) => setChoice(tr.id, e.detail)} />
            {:else if tr.choice.type === 'feat'}
              <Choice collapsible label={tr.name} value={draft.speciesChoices[tr.id] ?? ''}
                options={ORIGIN_FEATS.map((f) => ({ value: f.id, label: f.name, reference: { type: 'feat', id: f.id } }))}
                on:change={(e) => setFeat(tr.id, e.detail)}
                on:manualLookup={(event) => dispatch('manualLookup', event.detail)} />
              {@const feat = draft.speciesChoices[tr.id] ? getFeat(draft.speciesChoices[tr.id]) : null}
              {#if feat}
                <FeatChoiceFields
                  {feat}
                  level={draft.knownCharacterLevel ?? draft.level}
                  selectionKey={`species:${tr.id}`}
                  selections={draft.featChoices?.[`species:${tr.id}`] ?? draft.featChoices?.[feat.id] ?? {}}
                  skillProficiencies={[...taken]}
                  skillExpertise={[...(draft.knownExpertise ?? []), ...(draft.expertise ?? [])]}
                  savingThrowProficiencies={getClass(draft.classId)?.savingThrows ?? []}
                  on:change={(event) => setFeatChoices(event.detail)}
                />
              {/if}
            {/if}
          </article>
        {/each}
      </div>
    </Section>
  {/if}
</div>

<style>
  .step { display: grid; gap: 14px; }
  .automatic { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(204px, 100%), 1fr)); gap: 6px 16px; }
  .automatic .trait-row { padding: 4px 0; }
  .trait-list { display: grid; gap: 8px; }
  .trait-card { display: grid; gap: 8px; padding: 10px 12px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); }
  .trait-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 32px; }
  .trait-row strong { font: 600 14px/1.3 var(--font-body); }
  .trait-acquire { margin: 0; color: var(--text-muted); font-size: 13px; }
  .trait-grants { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(220px,100%), 1fr)); gap: 6px; }
  .trait-grant { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 44px; padding: 6px 10px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface-2); color: var(--text); font-size: 14px; line-height: 1.4; }
</style>
