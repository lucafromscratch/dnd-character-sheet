<script>
  import { draftFeat, featOption, libraryOptions } from '../../lib/libraryFeats.js'
  import { t, format, skillName, abilityName } from '../../i18n/index.js'
  import { SPECIES, SKILLS, ORIGIN_FEATS, getClass } from '../../lib/dataAccess.js'
  import { traitSection } from '../../lib/reference.js'
  import { speciesBenefits, lineageSpellChoice, optionGrants } from '../../lib/speciesGrants.js'
  import { formatDistance } from '../../lib/distance.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { takenSkills } from '../../lib/characterBuilder.js'
  import Choice from '../ui/Choice.svelte'
  import Section from './Section.svelte'
  import FeatChoiceFields from './FeatChoiceFields.svelte'
  import Benefit from '../ui/Benefit.svelte'
  import GrantTable from '../ui/GrantTable.svelte'

  export let draft
  export let spells

  $: species = SPECIES.find((s) => s.id === draft.speciesId)
  $: benefits = speciesBenefits(species, draft.speciesChoices, draft.level)
  $: automatic = benefits.traits.filter(tr => !tr.choice)
  $: choices = benefits.traits.filter(tr => tr.choice)
  $: acquired = choices.filter(tr => tr.choice.type === 'option').map(tr => {
    const option = traitSection(tr).options.find(item => item.id === draft.speciesChoices[tr.id])
    return { trait: tr, option, grants: optionGrants(option, species, { wizard: true }) }
  }).filter(item => item.grants.length || item.option?.rule || item.option?.summary)
  $: taken = takenSkills(draft)
  const traitHint = (trait, translate) => {
    const key = 'reference.traitHints.' + trait.id
    const hint = translate(key)
    return hint === key ? trait.description || trait.summary : hint
  }
  const traitPage = (draft, traitId, optionId) => ({
    type: 'species', id: draft.speciesId, anchor: traitId,
    choices: optionId ? { ...draft.speciesChoices, [traitId]: optionId } : draft.speciesChoices,
  })

  const pickSpecies = (id) => {
    if (id === draft.speciesId) return
    draft = { ...draft, speciesId: id, speciesChoices: {}, speciesSpellChoices: {}, speciesSpellcastingAbility: '' }
  }
  const setChoice = (traitId, value) => {
    const speciesSpellChoices = { ...draft.speciesSpellChoices }
    delete speciesSpellChoices[traitId]
    draft = { ...draft, speciesSpellChoices, speciesChoices: { ...draft.speciesChoices, [traitId]: value } }
  }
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

  const skillOptions = (tr, taken, draft) => (tr.choice.options === 'any' ? SKILLS.map((s) => s.id) : tr.choice.options)
    .map((id) => ({ value: id, label: skillName(id), disabled: taken.has(id) && draft.speciesChoices[tr.id] !== id }))
</script>

<div class="step">
  <Choice issue="species" heading={$t('wizard.chooseSpecies')}
    label={$t('wizard.species')} value={draft.speciesId}
    options={SPECIES.map((s) => ({
      value: s.id, label: s.name,
      hint: `${s.size} · ${formatDistance(s === species ? benefits.speed : s.speed, $distanceUnit)}`,
      reference: { type: 'species', id: s.id, choices: s === species ? draft.speciesChoices : {} },
    }))}
    on:change={(e) => pickSpecies(e.detail)}
  />

  {#if choices.length}
    <Section title={$t('wizard.choices')}>
      <div class="trait-list">
        {#each choices as tr (tr.id)}
          <article class="trait-card" data-issue={`trait:${tr.id}`}>
            <Benefit title={tr.name} reference={traitPage(draft, tr.id)}
              description={tr.choice.type === 'option' ? traitHint(tr, $t) : tr.description || tr.summary} />
            {#if tr.choice.type === 'option'}
              <Choice compact label={tr.name} value={draft.speciesChoices[tr.id] ?? ''}
                options={tr.choice.options.map((o) => ({ value: o.id, label: o.name, reference: traitPage(draft, tr.id, o.id) }))}
                on:change={(e) => setChoice(tr.id, e.detail)} />
              {@const chosen = tr.choice.options.find((o) => o.id === draft.speciesChoices[tr.id])}
              {#if ['elf__elven_lineage', 'gnome__gnomish_lineage'].includes(tr.id)}
                <p class="trait-acquire">{$t('wizard.lineageSpellcastingAbilityHint')}</p>
                <Choice compact issue="speciesSpellcastingAbility" label={$t('wizard.lineageSpellcastingAbility')} value={draft.speciesSpellcastingAbility ?? ''}
                  options={abilityOptions} on:change={(e) => draft = { ...draft, speciesSpellcastingAbility: e.detail }} />
                {#if lineageSpellChoice(chosen)}
                  <p class="trait-acquire">{$t('wizard.elfCantrip')}</p>
                  <Choice compact issue={`speciesSpell:${tr.id}`} label={$t('wizard.elfCantrip')} value={draft.speciesSpellChoices?.[tr.id] ?? ''}
                    options={wizardCantrips.map((spell) => ({ value: spell.id, label: spell.name, reference: { type: 'spell', id: spell.id } }))}
                    on:change={(e) => setSpellChoice(tr.id, e.detail)} />
                {/if}
              {/if}
            {:else if tr.choice.type === 'skill'}
              <Choice compact label={tr.name} value={draft.speciesChoices[tr.id] ?? ''} options={skillOptions(tr, taken, draft)} on:change={(e) => setChoice(tr.id, e.detail)} />
            {:else if tr.choice.type === 'feat'}
              <Choice label={tr.name} value={draft.speciesChoices[tr.id] ?? ''}
                options={[...ORIGIN_FEATS, ...libraryOptions(draft, true)].map(featOption)}
                on:change={(e) => setFeat(tr.id, e.detail)} />
              {@const feat = draft.speciesChoices[tr.id] ? draftFeat(draft, draft.speciesChoices[tr.id]) : null}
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
  {#if automatic.length || acquired.length}
    <div class="benefits" class:split={automatic.length && acquired.length}>
      {#each acquired as item (item.trait.id)}
        <Section title={$t('reference.benefits') + ' · ' + item.option.name}>
          {#if item.grants.length}
            <GrantTable grants={item.grants} />
          {:else}
            <Benefit title={item.trait.name} description={item.option.rule || item.option.summary}
              reference={traitPage(draft, item.trait.id)} />
          {/if}
        </Section>
      {/each}
      {#if automatic.length}
        <Section title={$t('reference.gained')} count={automatic.length} done>
          <div class="automatic">
            {#each automatic as tr (tr.id)}
              <Benefit icon={tr.id} title={tr.name} description={tr.description || tr.summary}
                summary={tr.id === 'darkvision' && tr.range ? format($t('reference.visionShort'), { distance: tr.range + ' m' }) : ''}
                reference={traitPage(draft, tr.id)} />
            {/each}
          </div>
        </Section>
      {/if}
    </div>
  {/if}
</div>

<style>
  .step, .benefits { display: grid; gap: 14px; grid-template-columns: minmax(0, 1fr); }
  @container (min-width: 700px) {
    .split { grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); align-items: start; }
  }
  .automatic { display: grid; gap: 12px; }
  .trait-list { display: grid; gap: 8px; }
  .trait-card { display: grid; gap: 8px; padding: 10px 12px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); }
  .trait-acquire { margin: 0; color: var(--text-muted); font-size: 13px; }
</style>
