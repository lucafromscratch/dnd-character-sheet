<script>
  import { draftFeat, featOption } from '../../lib/libraryFeats.js'
  import { t, format, abilityName, skillName, toolName } from '../../i18n/index.js'
  import { CLASSES, EPIC_BOONS, FIGHTING_STYLES, MANEUVERS, SKILLS, getClass, getFeat, findFeature, findSubclassFeature } from '../../lib/dataAccess.js'
  import { hasValidFeatChoices, resetClassChoices, getRequirements, masteryOptions, classSkillOptions, takenSkills, draftProficiencies, eligibleGeneralFeats } from '../../lib/characterBuilder.js'
  import { updateProgression, wizardToolOptions } from './wizardState.js'
  import Choice from '../ui/Choice.svelte'
  import Section from './Section.svelte'
  import CreationHp from './CreationHp.svelte'
  import NumberStepper from './NumberStepper.svelte'
  import Benefit from '../ui/Benefit.svelte'
  import { featureReference } from '../ui/manual.js'
  import InfoList from './InfoList.svelte'
  import FeatChoiceFields from './FeatChoiceFields.svelte'

  export let draft
  export let spells

  $: cls = getClass(draft.classId)
  $: requirements = cls ? getRequirements(draft) : null
  $: progression = requirements?.progression
  $: masteryChoices = cls ? masteryOptions(cls.id, draft.knownMasteries ?? []).map((weapon) => {
    return { value: weapon.id, label: weapon.name, reference: { type: 'weapon', id: weapon.id } }
  }) : []
  $: skillChoices = requirements?.skills ? classSkillOptions(draft).map((id) => ({ value: id, label: skillName(id) })) : []
  $: ({ tools, savingThrowsFor } = draftProficiencies(draft, progression))
  $: toolChoices = requirements?.toolChoice ? wizardToolOptions(tools, 'class-tools', requirements.toolChoice.groups, $t) : []
  $: availableFeats = eligibleGeneralFeats(draft).map(featOption)
  $: abilityChoices = ['str', 'dex', 'con', 'int', 'wis', 'cha'].map((id) => ({ value: id, label: abilityName(id) }))
  $: knownSkills = [...takenSkills(draft)]
  $: knownStyles = [...Object.values(draft.styles), ...(draft.knownStyles ?? [])]
  $: knownExpertise = draft.knownExpertise ?? []
  $: featuresByLevel = (() => {
    const groups = (progression?.features ?? []).reduce((groups, feature) => {
      const classFeature = findFeature(feature.id, cls.id)
      const subclassFeature = findSubclassFeature(feature.id)
      const record = classFeature ?? subclassFeature
      let asi = null
      let selectedFeat = null
      const controls = []
      if (feature.id === 'asi') {
        const pick = draft.asi[feature.level]
        if (pick?.choice === 'feat' && pick.feat) {
          selectedFeat = draftFeat(draft, pick.feat)
        }
        const currentPick = pick ?? { mode: 'plus2', choice: 'asi' }
        asi = {
          level: feature.level,
          pick: currentPick,
          selectedFeat,
          selectionKey: selectedFeat ? `asi:${feature.level}:${selectedFeat.id}` : '',
          value: currentPick.choice === 'feat' ? (currentPick.feat ?? '') : 'asi',
          options: [{ value: 'asi', label: $t('wizard.asi') }, ...availableFeats],
          abilityOptions: abilityChoices,
        }
      }
      if (record?.choice?.catalog === 'fightingStyles') {
        controls.push({ id: `style:${feature.id}`, label: $t('wizard.missing.style'), options: FIGHTING_STYLES.map((item) => ({ value: item.id, label: item.name, reference: { type: 'feat', id: item.id }, disabled: knownStyles.includes(item.id) && item.id !== draft.styles[feature.id] })), value: draft.styles[feature.id] ? [draft.styles[feature.id]] : [], max: 1 })
      }
      if (progression?.maneuverFeature?.id === feature.id) {
        controls.push({ id: 'maneuvers', label: $t('wizard.maneuvers'), options: MANEUVERS.map((item) => ({ value: item.id, label: item.name, reference: { type: 'rule', id: item.id } })), value: draft.maneuvers, max: progression.maneuverCount })
      }
      if (feature.id.startsWith('subclass_')) controls.push({ id: 'subclass', label: $t('wizard.subclass'), options: progression.subclassOptions.map((item) => {
        return { value: item.id, label: item.name, reference: { type: 'subclass', id: item.id } }
      }), value: draft.subclassId ? [draft.subclassId] : [], max: 1 })
      if (feature.id === 'weapon_mastery') controls.push({ id: 'weapon-masteries', label: $t('wizard.masteries'), options: masteryChoices, value: draft.masteries, max: progression.weaponMasteryCount })
      if (record?.choice?.category === 'epic_boon') controls.push({ id: 'epic-boon', label: $t('wizard.epicBoon'), options: EPIC_BOONS.map((item) => ({ value: item.id, label: item.name, reference: { type: 'feat', id: item.id } })), value: draft.boon ? [draft.boon] : [], max: 1 })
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
          const options = (need.options === 'any' ? SKILLS.map((item) => item.id) : need.options ?? []).map((id) => ({ value: id, label: skillName(id), disabled: knownSkills.includes(id) && pick.skill !== id && !pick.skills?.includes(id) }))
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
        if (need.tools) {
          const id = `prof-tool:${feature.id}`
          controls.push({ id, label: $t('wizard.tool'), options: wizardToolOptions(tools, id, [need.tools.group], $t), value: pick.tool ? [pick.tool] : [], max: 1 })
        }
      }
      const level = groups.find((group) => group.level === feature.level)
      const item = {
        uid: `${feature.id}-${feature.level}`,
        id: feature.id,
        title: feature.name,
        description: record?.description,
        reference: featureReference(feature),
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
      const priority = (item) => item.id === 'class-skills' ? -2 : item.id === 'class-tools' ? -1 : item.controls.length ? 0 : 1
      levelOne.items.sort((a, b) => priority(a) - priority(b))
    }
    return groups.sort((a, b) => a.level - b.level)
  })()

  const hasChoice = (item) => Boolean(item.asi || item.controls?.length)
  $: decisions = featuresByLevel.filter(group => group.items.some(hasChoice))
  $: gains = featuresByLevel.flatMap(group => group.items
    .filter(item => !hasChoice(item))
    .map(item => ({ ...item, level: group.level })))
  const isComplete = (item, draft, tools) => {
    if (item.featChoice && (tools.hasConflict(item.featChoice.selectionKey) || !hasValidFeatChoices(draft, item.featChoice.feat, item.featChoice.selectionKey))) return false
    if (item.asi) {
      const pick = item.asi.pick
      if (pick.choice === 'feat') return Boolean(pick.feat)
      return Boolean(pick.a && (pick.mode === 'plus2' || (pick.b && pick.b !== pick.a)))
    }
    return (item.controls ?? []).every(control => control.value.length === control.max && !tools.hasConflict(control.id))
  }
  const updateSelection = (event) => {
    const { id, value, field, level } = event.detail
    if (id === 'asi') {
      const pick = draft.asi[level] ?? { mode: 'plus2' }
      const next = field === 'choice' ? (value === 'asi' ? { ...pick, choice: 'asi', feat: '' } : { ...pick, choice: 'feat', feat: value }) : { ...pick, [field]: value }
      draft = { ...draft, asi: { ...draft.asi, [level]: next } }
    } else if (id === 'weapon-masteries' || id === 'expertise' || id === 'maneuvers') {
      draft = { ...draft, [id === 'weapon-masteries' ? 'masteries' : id]: value }
    } else if (id === 'subclass') {
      draft = updateProgression(draft, { subclassId: value[0] ?? '' }, spells)
    } else if (id === 'epic-boon') {
      draft = { ...draft, boon: value[0] ?? '' }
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
    } else if (id === 'class-skills') {
      const expertise = draft.expertise.filter(skill => value.includes(skill) || !draft.classSkills.includes(skill))
      draft = { ...draft, classSkills: value, expertise }
    } else if (id === 'class-tools') draft = { ...draft, toolChoices: value }
  }
  const setFeatChoices = ({ selectionKey, selections }) => {
    draft = { ...draft, featChoices: { ...(draft.featChoices ?? {}), [selectionKey]: selections } }
  }

  const pickClass = (id) => {
    if (id === draft.classId) return
    draft = resetClassChoices(draft, id)
  }
  const setLevel = (level) => {
    draft = updateProgression(draft, { level }, spells)
  }
  const itemsText = (option) => {
    const list = (option.items ?? []).map((i) => `${i.quantity > 1 ? i.quantity + ' ' : ''}${i.name}`)
    return [...list, `${option.gold} ${$t('inventory.coin.gp')}`].join(', ')
  }
</script>

<div class="step">
  <Choice issue="class" heading={$t('wizard.chooseClass')}
    label={$t('wizard.class')} value={draft.classId}
    options={CLASSES.map((c) => ({ value: c.id, label: c.name, hint: `${$t('wizard.hitDie')} ${c.hitDie}`, reference: { type: 'class', id: c.id } }))}
    on:change={(e) => pickClass(e.detail)}
  />

  {#if cls}
    <div class="level-picker card" data-issue="level">
      <strong>{$t('wizard.level')}</strong>
      <NumberStepper label={$t('wizard.level')} value={draft.level} on:change={(e) => setLevel(e.detail)} />
    </div>

    <CreationHp bind:draft />

    {#if decisions.length}
      <Section title={$t('reference.classChoices')}>
        {#if tools.conflicts.length}
          <p class="warn" role="alert" data-issue="toolConflict" tabindex="-1">{format($t('wizard.toolConflict'), { tools: tools.conflicts.map(toolName).join(', ') })}</p>
        {/if}
        <div class="level-gains">
          {#each decisions as group (group.level)}
            {@const choices = group.items.filter(hasChoice)}
            {@const done = choices.filter(item => isComplete(item, draft, tools)).length}
            <details class="level-gain" open={choices.length > done}>
              <summary>
                {$t('wizard.level')} {group.level}
                <span class:done={done === choices.length}>
                  {done === choices.length ? '✓ ' + $t('wizard.complete') : `${done}/${choices.length}`}
                </span>
              </summary>
              <InfoList items={choices}
                on:selectionChange={updateSelection} />
              {#each choices as item (item.uid)}
                {#if item.featChoice?.feat?.choices?.length || item.featChoice?.feat?.model}
                  <FeatChoiceFields
                    feat={item.featChoice.feat}
                    level={draft.knownCharacterLevel ?? draft.level}
                    selectionKey={item.featChoice.selectionKey}
                    selections={draft.featChoices?.[item.featChoice.selectionKey] ?? draft.featChoices?.[item.featChoice.feat.id] ?? {}}
                    {tools}
                    skillProficiencies={knownSkills}
                    skillExpertise={[...knownExpertise, ...(draft.expertise ?? [])]}
                    savingThrowProficiencies={savingThrowsFor(item.featChoice.selectionKey)}
                    on:change={(event) => setFeatChoices(event.detail)}
                  />
                {/if}
              {/each}
            </details>
          {/each}
        </div>
      </Section>
    {/if}

    <Section issue="equipment" title={$t('wizard.startingEquipment')}>
      <Choice label={$t('wizard.startingEquipment')} value={draft.equipment}
        options={cls.startingEquipment.map(option => ({
          value: option.id, label: option.id.toUpperCase(),
          detail: option.items ? itemsText(option) : format($t('wizard.goldOnly'), { gold: option.gold }),
        }))} on:change={event => draft = { ...draft, equipment: event.detail }} />
    </Section>

    {#if gains.length}
      <Section title={$t('reference.classGains')} count={gains.length} done>
        {#each gains as item (item.uid)}
          <Benefit icon="class" title={item.title} description={item.description}
            level={item.level} reference={item.reference} />
        {/each}
      </Section>
    {/if}
  {/if}
</div>

<style>
  .step { display: grid; gap: 14px; }
  .warn { margin: 0; padding: 8px 10px; border-left: 3px solid var(--danger); color: var(--danger); font-size: 13px; }
  .level-picker { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 14px; flex-wrap: wrap; }
  .level-gains { display: grid; gap: 6px; }
  .level-gain { padding-bottom: 4px; border-top: 1px solid var(--border); min-width: 0; }
  summary { padding: 14px 0; font: 600 15px/1.4 var(--font-body); cursor: pointer; }
  summary span { float: right; color: var(--warning); font-size: 13px; }
  summary .done { color: var(--success); }
</style>
