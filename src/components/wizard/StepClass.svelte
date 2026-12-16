<script>
  import { createEventDispatcher, tick } from 'svelte'
  import { t, format, abilityName, skillName } from '../../i18n/index.js'
  import { CLASSES, EPIC_BOONS, FIGHTING_STYLES, MANEUVERS, MASTERY_RULES, SKILLS, getClass, getFeat, getSubclass, findFeature, findSubclassFeature } from '../../lib/dataAccess.js'
  import { resetClassChoices, pruneDraft, getProgression, getRequirements, masteryOptions, classSkillOptions, takenSkills, toolChoiceOptions, eligibleGeneralFeats } from '../../lib/characterBuilder.js'
  import Choice from './Choice.svelte'
  import Section from './Section.svelte'
  import NumberStepper from './NumberStepper.svelte'
  import InfoList from './InfoList.svelte'
  import FeatChoiceFields from './FeatChoiceFields.svelte'

  export let draft
  const dispatch = createEventDispatcher()
  const withToolReferences = (options) => options.map((option) => ({
    ...option,
    reference: { type: 'tool', id: option.value.split(':')[0] },
  }))

  $: cls = getClass(draft.classId)
  $: progression = cls ? getProgression(draft) : null
  $: requirements = cls ? getRequirements(draft) : null
  $: masteryChoices = cls ? masteryOptions(cls.id, draft.knownMasteries ?? []).map((weapon) => {
    const rule = MASTERY_RULES.find((item) => item.id === weapon.mastery)
    return { value: weapon.id, label: weapon.name, reference: { type: 'weapon', id: weapon.id } }
  }) : []
  $: skillChoices = requirements?.skills ? classSkillOptions(draft).map((id) => ({ value: id, label: skillName(id) })) : []
  $: toolChoices = requirements?.toolChoice ? withToolReferences(toolChoiceOptions(requirements.toolChoice.groups)) : []
  $: availableFeats = eligibleGeneralFeats(draft).map((feat) => ({ ...feat, reference: { type: 'feat', id: feat.id } }))
  $: abilityChoices = ['str', 'dex', 'con', 'int', 'wis', 'cha'].map((id) => ({ value: id, label: abilityName(id) }))
  $: knownSkills = [...takenSkills(draft)]
  $: knownStyles = [...Object.values(draft.styles), ...(draft.knownStyles ?? [])]
  $: knownExpertise = draft.knownExpertise ?? []
  $: featuresByLevel = (() => {
    const groups = (progression?.features ?? []).reduce((groups, feature) => {
    const classFeature = findFeature(feature.id, cls.id)
    const subclassFeature = findSubclassFeature(feature.id)
    const record = classFeature ?? subclassFeature
    const choiceDescriptions = []
    let asi = null
    let selectedFeat = null
    const controls = []
    const featureDescription = record?.description
    if (feature.id === 'asi') {
      const pick = draft.asi[feature.level]
      if (pick?.choice === 'feat' && pick.feat) {
        selectedFeat = getFeat(pick.feat)
        if (selectedFeat?.description) choiceDescriptions.push(selectedFeat.description)
      }
      const currentPick = pick ?? { mode: 'plus2', choice: 'asi' }
      asi = {
        level: feature.level,
        pick: currentPick,
        selectedFeat,
        selectionKey: selectedFeat ? `asi:${feature.level}:${selectedFeat.id}` : '',
        value: currentPick.choice === 'feat' ? (currentPick.feat ?? '') : 'asi',
        options: [{ value: 'asi', label: $t('wizard.asi') }, ...availableFeats.map((feat) => ({ value: feat.id, label: feat.name, reference: feat.reference }))],
        abilityOptions: abilityChoices,
      }
    }
    if (record?.choice?.catalog === 'fightingStyles') {
      const style = FIGHTING_STYLES.find((item) => item.id === draft.styles[feature.id])
      if (style?.description) choiceDescriptions.push(style.description)
      controls.push({ id: `style:${feature.id}`, label: 'Scegli lo stile di combattimento', options: FIGHTING_STYLES.map((item) => ({ value: item.id, label: item.name, reference: { type: 'feat', id: item.id }, disabled: knownStyles.includes(item.id) && item.id !== draft.styles[feature.id] })), value: draft.styles[feature.id] ? [draft.styles[feature.id]] : [], max: 1 })
    }
    if (progression?.maneuverFeature?.id === feature.id && draft.maneuvers.length) {
      const maneuvers = draft.maneuvers.map((id) => MANEUVERS.find((item) => item.id === id)).filter(Boolean)
      choiceDescriptions.push(...maneuvers.map((item) => item.description).filter(Boolean))
    }
    if (progression?.maneuverFeature?.id === feature.id) {
      controls.push({ id: 'maneuvers', label: $t('wizard.maneuvers'), options: MANEUVERS.map((item) => ({ value: item.id, label: item.name, reference: { type: 'rule', id: item.id } })), value: draft.maneuvers, max: progression.maneuverCount })
    }
    if (feature.id.startsWith('subclass_')) controls.push({ id: 'subclass', label: $t('wizard.subclass'), options: progression.subclassOptions.map((item) => {
      const subclass = getSubclass(item.id)
      return { value: item.id, label: item.name, reference: { type: 'subclass', id: item.id } }
    }), value: draft.subclassId ? [draft.subclassId] : [], max: 1 })
    if (feature.id === 'weapon_mastery') controls.push({ id: 'weapon-masteries', label: $t('wizard.masteries'), options: masteryChoices, value: draft.masteries, max: progression.weaponMasteryCount })
    if (record?.choice?.category === 'epic_boon')     controls.push({ id: 'epic-boon', label: $t('wizard.epicBoon'), options: EPIC_BOONS.map((item) => ({ value: item.id, label: item.name, reference: { type: 'feat', id: item.id } })), value: draft.boon ? [draft.boon] : [], max: 1 })
    if (record?.choice?.type === 'expertise' && feature === progression.features.find((item) => (findFeature(item.id) ?? findSubclassFeature(item.id))?.choice?.type === 'expertise')) {
      const expertisePool = Array.isArray(record.choice.options)
        ? record.choice.options
        : knownSkills
      controls.push({ id: 'expertise', label: $t('wizard.expertise'), options: expertisePool.map((id) => ({ value: id, label: skillName(id), disabled: knownExpertise.includes(id) && !draft.expertise.includes(id) })), value: draft.expertise, max: progression.expertiseCount })
    }
    const profFeature = requirements?.profFeatures.find((item) => item.id === feature.id)
    if (profFeature) {
      const need = record?.choice ?? {}
      const pick = draft.profChoices[feature.id] ?? {}
      if (need.type === 'skill') {
        const options = (need.options === 'any' ? SKILLS.map((item) => item.id) : need.options ?? []).map((id) => ({ value: id, label: skillName(id), disabled: knownSkills.includes(id) }))
        const count = need.count ?? 1
        controls.push({
          id: `prof-skill:${feature.id}`,
          label: $t('wizard.skill'),
          options,
          value: count > 1 ? (pick.skills ?? []) : (pick.skill ? [pick.skill] : []),
          max: count,
        })
      }
      if (need.skills) controls.push({ id: `prof-skill:${feature.id}`, label: $t('wizard.skill'), options: cls.skillChoices.options.map((id) => ({ value: id, label: skillName(id), disabled: knownSkills.includes(id) && pick.skill !== id })), value: pick.skill ? [pick.skill] : [], max: 1 })
      if (need.tools) controls.push({ id: `prof-tool:${feature.id}`, label: $t('wizard.tool'), options: withToolReferences(toolChoiceOptions(['artisan'])), value: pick.tool ? [pick.tool] : [], max: 1 })
    }
    const level = groups.find((group) => group.level === feature.level)
    const item = {
      uid: `${feature.id}-${feature.level}`,
      id: feature.id,
      title: feature.name,
      reference: classFeature ? { type: 'classFeature', id: classFeature.id } : subclassFeature ? { type: 'subclassFeature', id: subclassFeature.id } : null,
      controls,
      asi,
      featChoice: selectedFeat
        ? { feat: selectedFeat, selectionKey: `asi:${feature.level}:${selectedFeat.id}` }
        : record?.choice?.category === 'epic_boon' && draft.boon
          ? { feat: getFeat(draft.boon), selectionKey: `boon:${draft.boon}` }
          : null,
    }
    if (level) level.items.push(item)
    else groups.push({ level: feature.level, items: [item] })
    return groups
    }, [])
    const addLevelItem = (levelNumber, item) => {
      const group = groups.find((candidate) => candidate.level === levelNumber)
      if (group) group.items.push(item)
      else groups.push({ level: levelNumber, items: [item] })
    }
    if (requirements?.skills) addLevelItem(1, { uid: 'class-skills-1', id: 'class-skills', title: $t('wizard.classSkills'), controls: [{ id: 'class-skills', label: $t('wizard.classSkills'), options: skillChoices, value: draft.classSkills, max: requirements.skills }] })
    if (requirements?.toolChoice) addLevelItem(1, { uid: 'class-tools-1', id: 'class-tools', title: $t('wizard.toolChoice'), controls: [{ id: 'class-tools', label: $t('wizard.toolChoice'), options: toolChoices, value: draft.toolChoices, max: requirements.toolChoice.count }] })
    const levelOne = groups.find((group) => group.level === 1)
    if (levelOne) {
      const priority = (item) => item.id === 'class-skills' ? -2 : item.id === 'class-tools' ? -1 : 0
      levelOne.items.sort((a, b) => priority(a) - priority(b))
    }
    return groups.sort((a, b) => a.level - b.level)
  })()

  const hasChoice = (item) => Boolean(item.asi || item.controls?.length)
  const isComplete = (item) => {
    if (item.asi) {
      const pick = item.asi.pick
      if (pick.choice === 'feat') return Boolean(pick.feat)
      return Boolean(pick.a && (pick.mode === 'plus2' || (pick.b && pick.b !== pick.a)))
    }
    return (item.controls ?? []).every((control) => (control.value ?? []).length >= control.max)
  }
  const allFeatures = () => featuresByLevel.flatMap((group) => group.items)
  const updateSelection = async (event) => {
    const { id, value, field, level } = event.detail
    if (id === 'asi') {
      const pick = draft.asi[level] ?? { mode: 'plus2' }
      const next = field === 'choice' ? (value === 'asi' ? { ...pick, choice: 'asi', feat: '' } : { ...pick, choice: 'feat', feat: value }) : { ...pick, [field]: value }
      draft = { ...draft, asi: { ...draft.asi, [level]: next } }
    } else if (id === 'weapon-masteries' || id === 'expertise' || id === 'maneuvers') {
      draft = { ...draft, [id === 'weapon-masteries' ? 'masteries' : id]: value }
    } else if (id === 'subclass' || id === 'epic-boon') {
      draft = { ...draft, [id === 'subclass' ? 'subclassId' : 'boon']: value[0] ?? '' }
    } else if (id.startsWith('style:')) {
      const featureId = id.slice('style:'.length)
      draft = { ...draft, styles: { ...draft.styles, [featureId]: value[0] ?? '' } }
    } else if (id.startsWith('prof-skill:') || id.startsWith('prof-tool:')) {
      const [kind, featureId] = id.split(':')
      const record = findFeature(featureId) ?? findSubclassFeature(featureId)
      const need = record?.choice ?? {}
      if (kind === 'prof-skill' && need.type === 'skill' && (need.count ?? 1) > 1) {
        draft = { ...draft, profChoices: { ...draft.profChoices, [featureId]: { ...draft.profChoices[featureId], skills: value } } }
      } else {
        draft = { ...draft, profChoices: { ...draft.profChoices, [featureId]: { ...draft.profChoices[featureId], [kind === 'prof-skill' ? 'skill' : 'tool']: value[0] ?? '' } } }
      }
    } else if (id === 'class-skills') draft = { ...draft, classSkills: value }
    else if (id === 'class-tools') draft = { ...draft, toolChoices: value }
    await tick()
    const all = allFeatures()
    const currentIndex = all.findIndex((item) => (item.controls ?? []).some((control) => control.id === id) || (id === 'asi' && item.asi?.level === level))
  }
  const setFeatChoices = ({ selectionKey, selections }) => {
    draft = { ...draft, featChoices: { ...(draft.featChoices ?? {}), [selectionKey]: selections } }
  }

  const pickClass = async (id) => {
    if (id === draft.classId) return
    draft = resetClassChoices(draft, id)
    await tick()
  }
  const setLevel = async (level) => {
    draft = pruneDraft({ ...draft, level })
    await tick()
  }
  const itemsText = (option) => {
    const list = (option.items ?? []).map((i) => `${i.quantity > 1 ? i.quantity + ' ' : ''}${i.name}`)
    return [...list, `${option.gold} ${$t('inventory.coin.gp')}`].join(', ')
  }
</script>

<div class="step">
  <Choice
    label={$t('wizard.class')} value={draft.classId}
    options={CLASSES.map((c) => ({ value: c.id, label: c.name, hint: `${$t('wizard.hitDie')} ${c.hitDie}`, reference: { type: 'class', id: c.id } }))}
    on:change={(e) => pickClass(e.detail)}
    on:manualLookup={(event) => dispatch('manualLookup', event.detail)}
  />

  {#if cls}
    <Section title={$t('wizard.level')}>
      <NumberStepper label={$t('wizard.level')} value={draft.level} on:change={(e) => setLevel(e.detail)} />
    </Section>

    <Section title={$t('wizard.classSummary')}>
      {#if featuresByLevel.length}
        <div class="level-gains">
          {#each featuresByLevel as group (group.level)}
            <div class="level-gain">
              <h4>Livello {group.level}</h4>
              <InfoList items={group.items}
                on:selectionChange={updateSelection} on:manualLookup={(event) => dispatch('manualLookup', event.detail)} />
              {#each group.items as item (item.uid)}
                {#if item.featChoice?.feat?.choices?.length}
                  <FeatChoiceFields
                    feat={item.featChoice.feat}
                    level={draft.knownCharacterLevel ?? draft.level}
                    selectionKey={item.featChoice.selectionKey}
                    selections={draft.featChoices?.[item.featChoice.selectionKey] ?? draft.featChoices?.[item.featChoice.feat.id] ?? {}}
                    skillProficiencies={knownSkills}
                    skillExpertise={[...knownExpertise, ...(draft.expertise ?? [])]}
                    savingThrowProficiencies={cls.savingThrows}
                    on:change={(event) => setFeatChoices(event.detail)}
                  />
                {/if}
              {/each}
            </div>
          {/each}
        </div>
      {/if}
    </Section>

    <Section title={$t('wizard.startingEquipment')}>
      <div class="options" role="radiogroup" aria-label={$t('wizard.startingEquipment')}>
        {#each cls.startingEquipment as option}
          <button type="button" role="radio" class="pick option" class:selected={draft.equipment === option.id} aria-checked={draft.equipment === option.id}
            on:click={() => draft = { ...draft, equipment: option.id }}>
            <strong>{option.id.toUpperCase()}</strong>
            <span>{option.items ? itemsText(option) : format($t('wizard.goldOnly'), { gold: option.gold })}</span>
          </button>
        {/each}
      </div>
    </Section>
  {/if}
</div>

<style>
  .step { display: grid; gap: 14px; }
  .level-gains { display: grid; gap: 14px; }
  .level-gain { display: grid; gap: 8px; }
  .level-gain h4 { margin: 0; font: 600 14px/1.4 var(--font-body); }
  .options { display: grid; gap: 8px; }
  .option { display: grid; grid-template-columns: 1fr; justify-items: center; gap: 8px; padding: 10px 12px; }
  .option span { font-size: 13px; line-height: 1.45; color: var(--text-muted); }
</style>
