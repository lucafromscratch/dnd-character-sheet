<script>
  import { featOption } from '../../lib/libraryFeats.js'
  import { t, format, skillName, abilityName } from '../../i18n/index.js'
  import { SKILLS, FIGHTING_STYLES, EPIC_BOONS, MANEUVERS, getClass, getFeat, findFeature, findSubclassFeature } from '../../lib/dataAccess.js'
  import {
    ABILITY_IDS, getRequirements, classSkillOptions, takenSkills, draftProficiencies, masteryOptions, pruneDraft, skillConflicts, eligibleGeneralFeats,
  } from '../../lib/characterBuilder.js'
  import { wizardToolOptions } from './wizardState.js'
  import Choice from '../ui/Choice.svelte'
  import Multi from './Multi.svelte'
  import Section from './Section.svelte'
  import Benefit from '../ui/Benefit.svelte'
  import FeatChoiceFields from './FeatChoiceFields.svelte'
  import ProficiencyNotices from './ProficiencyNotices.svelte'

  // Scelte che una classe richiede: sottoclasse, abilità, strumenti, maestria, padronanze, stili, manovre,
  // aumenti dei punteggi e dono epico. Serve sia alla creazione sia al passaggio di livello e al multiclasse:
  // `getRequirements` conta solo ciò che è nuovo rispetto al livello di partenza della bozza.
  export let draft
  export let showMasteries = true

  $: cls = getClass(draft.classId)
  $: req = getRequirements(draft)
  $: ({ tools, warnings, savingThrowsFor } = draftProficiencies(draft, req?.progression))
  $: conflicts = skillConflicts(draft)
  $: skillOpts = cls ? classSkillOptions(draft).map((id) => ({ value: id, label: skillName(id) })) : []
  $: proficient = [...takenSkills(draft)]
  $: expertiseChoiceOptions = req?.progression.features.flatMap((feature) => {
    const choice = findSubclassFeature(feature.id)?.choice ?? findFeature(feature.id)?.choice
    return choice?.type === 'expertise' && Array.isArray(choice.options) ? choice.options : []
  }) ?? []
  $: expertisePool = expertiseChoiceOptions.length ? expertiseChoiceOptions : proficient
  $: expertiseOpts = expertisePool.map((id) => ({ value: id, label: skillName(id), disabled: (draft.knownExpertise ?? []).includes(id) }))
  $: masteryOpts = cls ? masteryOptions(cls.id, draft.knownMasteries ?? []).map((w) => ({ value: w.id, label: w.name, reference: { type: 'weapon', id: w.id }, hint: `${w.damage} ${w.damageType}` })) : []
  $: styleTaken = [...Object.values(draft.styles), ...(draft.knownStyles ?? [])]

  const setLevelDraft = (patch) => { draft = pruneDraft({ ...draft, ...patch }) }
  const setSubclass = (id) => setLevelDraft({ subclassId: id })
  const setAsi = (level, patch) => { draft = { ...draft, asi: { ...draft.asi, [level]: { mode: 'plus2', ...draft.asi[level], ...patch } } } }
  const setAsiSelection = (level, value) => setAsi(level, value === 'asi'
    ? { choice: 'asi', feat: '' }
    : { choice: 'feat', feat: value })
  const setProf = (featureId, patch) => { draft = { ...draft, profChoices: { ...draft.profChoices, [featureId]: { ...draft.profChoices[featureId], ...patch } } } }
  const setFeatChoices = ({ selectionKey, selections }) => {
    draft = { ...draft, featChoices: { ...(draft.featChoices ?? {}), [selectionKey]: selections } }
  }

  const abilityOptions = ABILITY_IDS.map((id) => ({ value: id, label: abilityName(id) }))
  $: generalFeats = eligibleGeneralFeats(draft)
  const profNeed = (featureId) => findSubclassFeature(featureId)?.choice ?? findFeature(featureId)?.choice ?? {}
  const featureName = (id) => (findSubclassFeature(id) ?? findFeature(id))?.name ?? id
</script>

{#if cls && req}
<div class="choices">
  <ProficiencyNotices bind:draft {warnings} />
  {#if req.chooseSubclass}
    <Section title={$t('wizard.subclass')} count={draft.subclassId ? '1/1' : '0/1'} done={Boolean(draft.subclassId)}>
      <Choice label={$t('wizard.subclass')} value={draft.subclassId}
        options={req.progression.subclassOptions.map((s) => ({ value: s.id, label: s.name, reference: { type: 'subclass', id: s.id } }))} on:change={(e) => setSubclass(e.detail)} />
    </Section>
  {/if}

  {#if req.skills > 0}
  <Section title={$t('wizard.classSkills')} count={`${draft.classSkills.length}/${req.skills}`} done={draft.classSkills.length === req.skills}
    hint={format($t('wizard.classSkillsHint'), { count: req.skills })}>
    <Multi label={$t('wizard.classSkills')} options={skillOpts} value={draft.classSkills} max={req.skills}
      on:change={(e) => draft = { ...draft, classSkills: e.detail, expertise: draft.expertise.filter((s) => e.detail.includes(s) || !draft.classSkills.includes(s)) }} />
    {#if conflicts.length}<p class="warn" role="alert">{format($t('wizard.skillConflict'), { skills: conflicts.map(skillName).join(', ') })}</p>{/if}
  </Section>

  {/if}

  {#if req.toolChoice}
    <Section title={$t('wizard.toolChoice')} count={`${draft.toolChoices.length}/${req.toolChoice.count}`} done={draft.toolChoices.length === req.toolChoice.count}>
      <Multi label={$t('wizard.toolChoice')} options={wizardToolOptions(tools, 'class-tools', req.toolChoice.groups, $t)} value={draft.toolChoices} max={req.toolChoice.count}
        on:change={(e) => draft = { ...draft, toolChoices: e.detail }} />
    </Section>
  {/if}

  {#each req.profFeatures as f (f.id)}
    {@const need = profNeed(f.id)}
    <Section title={featureName(f.id)} hint={$t('wizard.profChoiceHint')}>
      {#if need.type === 'skill'}
        {@const skillOptions = (need.options === 'any' ? SKILLS.map((item) => item.id) : need.options ?? []).map((id) => ({ value: id, label: skillName(id), disabled: proficient.includes(id) }))}
        {#if (need.count ?? 1) > 1}
          <Multi label={$t('wizard.skill')} options={skillOptions} value={draft.profChoices[f.id]?.skills ?? []} max={need.count}
            on:change={(e) => setProf(f.id, { skills: e.detail })} />
        {:else}
          <Choice compact label={$t('wizard.skill')} value={draft.profChoices[f.id]?.skill ?? ''}
            options={skillOptions.map((option) => ({ ...option, disabled: option.disabled && draft.profChoices[f.id]?.skill !== option.value }))}
            on:change={(e) => setProf(f.id, { skill: e.detail })} />
        {/if}
      {/if}
      {#if need.skills}
        <Choice compact label={$t('wizard.skill')} value={draft.profChoices[f.id]?.skill ?? ''}
          options={(cls.skillChoices.options).map((id) => ({ value: id, label: skillName(id), disabled: proficient.includes(id) && draft.profChoices[f.id]?.skill !== id }))}
          on:change={(e) => setProf(f.id, { skill: e.detail })} />
      {/if}
      {#if need.tools}
        <Choice compact label={$t('wizard.tool')} value={draft.profChoices[f.id]?.tool ?? ''} options={wizardToolOptions(tools, `prof-tool:${f.id}`, [need.tools.group], $t)}
          on:change={(e) => setProf(f.id, { tool: e.detail })} />
      {/if}
    </Section>
  {/each}

  {#if req.expertise > 0}
    <Section title={$t('wizard.expertise')} count={`${draft.expertise.length}/${req.expertise}`} done={draft.expertise.length === req.expertise}
      hint={$t('wizard.expertiseHint')}>
      <Multi label={$t('wizard.expertise')} options={expertiseOpts} value={draft.expertise} max={req.expertise}
        on:change={(e) => draft = { ...draft, expertise: e.detail }} />
    </Section>
  {/if}

  {#if req.masteries > 0 && showMasteries}
    <Section title={$t('wizard.masteries')} count={`${draft.masteries.length}/${req.masteries}`} done={draft.masteries.length === req.masteries}
      hint={$t('wizard.masteriesHint')}>
      <Multi label={$t('wizard.masteries')} options={masteryOpts} value={draft.masteries} max={req.masteries}
        on:change={(e) => draft = { ...draft, masteries: e.detail }} />
    </Section>
  {/if}

  {#each req.styleFeatures as f (f.id)}
    <Section title={featureName(f.id)} count={draft.styles[f.id] ? '1/1' : '0/1'} done={Boolean(draft.styles[f.id])}>
      <Choice compact label={featureName(f.id)} value={draft.styles[f.id] ?? ''}
        options={FIGHTING_STYLES.map((s) => ({ value: s.id, label: s.name, reference: { type: 'feat', id: s.id }, disabled: styleTaken.includes(s.id) && draft.styles[f.id] !== s.id }))}
        on:change={(e) => draft = { ...draft, styles: { ...draft.styles, [f.id]: e.detail } }} />
    </Section>
  {/each}

  {#if req.maneuvers > 0}
    <Section title={$t('wizard.maneuvers')} count={`${draft.maneuvers.length}/${req.maneuvers}`} done={draft.maneuvers.length === req.maneuvers}>
      <Multi label={$t('wizard.maneuvers')} options={MANEUVERS.map((m) => ({ value: m.id, label: m.name, reference: { type: 'rule', id: m.id } }))} value={draft.maneuvers} max={req.maneuvers}
        on:change={(e) => draft = { ...draft, maneuvers: e.detail }} />
    </Section>
  {/if}

  {#each req.asiLevels as level (level)}
    {@const pick = draft.asi[level] ?? { mode: 'plus2' }}
    {@const selectedFeat = pick.choice === 'feat' ? generalFeats.find((feat) => feat.id === pick.feat) : null}
    <Section title={format($t('wizard.asiAtLevel'), { level })} count={pick.choice === 'feat' ? (pick.feat ? '✓' : '0/1') : pick.a && (pick.mode === 'plus2' || (pick.b && pick.b !== pick.a)) ? '✓' : '0/1'}
      done={pick.choice === 'feat' ? Boolean(pick.feat) : Boolean(pick.a && (pick.mode === 'plus2' || (pick.b && pick.b !== pick.a)))}>
      <Choice compact label={$t('reference.types.feat')} value={pick.choice === 'feat' ? (pick.feat ?? '') : 'asi'}
        options={[{ value: 'asi', label: $t('wizard.asi') }, ...generalFeats.map(featOption)]}
        on:change={(e) => setAsiSelection(level, e.detail)} />
      {#if pick.choice === 'feat'}
        {#if selectedFeat?.choices?.length || selectedFeat?.model}
          <FeatChoiceFields
            feat={selectedFeat}
            level={draft.knownCharacterLevel ?? draft.level}
            selectionKey={`asi:${level}:${selectedFeat.id}`}
            selections={draft.featChoices?.[`asi:${level}:${selectedFeat.id}`] ?? draft.featChoices?.[selectedFeat.id] ?? {}}
            {tools}
            skillProficiencies={proficient}
            skillExpertise={[...(draft.knownExpertise ?? []), ...(draft.expertise ?? [])]}
            savingThrowProficiencies={savingThrowsFor(`asi:${level}:${selectedFeat.id}`)}
            on:change={(event) => setFeatChoices(event.detail)}
          />
        {/if}
      {:else}
      {@const asiFeature = findFeature('asi')}
      {#if asiFeature?.description}<Benefit title={asiFeature.name} reference={{ type: 'class', id: cls.id, anchor: 'level-' + level, feature: 'asi' }} description={asiFeature.description} />{/if}
      <Choice compact label={$t('wizard.asi')} value={pick.mode}
        options={[{ value: 'plus2', label: '+2' }, { value: 'split', label: '+1 / +1' }]} on:change={(e) => setAsi(level, { mode: e.detail })} />
      <div class="asi-row">
        <Choice compact label={$t('wizard.asiFirst')} value={pick.a ?? ''} options={abilityOptions} on:change={(e) => setAsi(level, { a: e.detail })} />
        {#if pick.mode !== 'plus2'}
          <Choice compact label={$t('wizard.asiSecond')} value={pick.b ?? ''} options={abilityOptions.map((o) => ({ ...o, disabled: o.value === pick.a }))}
            on:change={(e) => setAsi(level, { b: e.detail })} />
        {/if}
      </div>
      {/if}
    </Section>
  {/each}

  {#if req.epicBoon}
    <Section title={$t('wizard.epicBoon')} count={draft.boon ? '1/1' : '0/1'} done={Boolean(draft.boon)}>
      <Choice label={$t('wizard.epicBoon')} value={draft.boon} options={EPIC_BOONS.map((b) => ({ value: b.id, label: b.name, reference: { type: 'feat', id: b.id } }))}
        on:change={(e) => draft = { ...draft, boon: e.detail }} />
      {@const boon = draft.boon ? getFeat(draft.boon) : null}
      {#if boon?.choices?.length}
        <FeatChoiceFields
          feat={boon}
          level={draft.knownCharacterLevel ?? draft.level}
          selectionKey={`boon:${boon.id}`}
          selections={draft.featChoices?.[`boon:${boon.id}`] ?? draft.featChoices?.[boon.id] ?? {}}
          {tools}
          skillProficiencies={proficient}
          skillExpertise={[...(draft.knownExpertise ?? []), ...(draft.expertise ?? [])]}
          savingThrowProficiencies={savingThrowsFor(`boon:${boon.id}`)}
          on:change={(event) => setFeatChoices(event.detail)}
        />
      {/if}
    </Section>
  {/if}


</div>
{/if}

<style>
  .choices { display: grid; gap: 14px; }
  .warn { margin: 0; padding: 8px 10px; border-left: 3px solid var(--danger); color: var(--danger); font-size: 13px; }
  .asi-row { display: grid; gap: 8px; }
</style>
