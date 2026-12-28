<script>
  import { createEventDispatcher } from 'svelte'
  import { character, updateCharacter } from '../../stores/character.js'
  import { t, format, abilityName, className, gameDataText, gameDataTextById, skillName, toolName } from '../../i18n/index.js'
  import { removeClassPatch } from '../../lib/classRemoval.js'
  import { sameClass } from '../../lib/classGrants.js'
  import { totalLevel, getSkillProfLevel } from '../../lib/dndCalc.js'
  import { getSpellSlotTotals } from '../../lib/spellcasting.js'
  import { getCharacterResourcePools } from '../../lib/resources.js'
  import { ARMOR_PROFICIENCY_OPTIONS, WEAPON_PROFICIENCY_OPTIONS, languagesOf } from '../../lib/proficiencies.js'
  import Modal from '../ui/Modal.svelte'

  export let original
  export let entry
  const dispatch = createEventDispatcher()
  const cancel = () => dispatch('cancel')
  // Render the exact change we will submit. The store rejects it if the
  // sheet has changed since the level dialog was opened.
  const patch = removeClassPatch(original, entry.classId)
  const next = { ...original, ...patch }
  const grants = original.classGrants?.find(r => sameClass(r.classId, entry.classId))
  const lost = (before, after) => before.filter(v => !after.includes(v))
  const delta = (before, after) => before + ' → ' + after
  const skills = Object.keys(original.skillProfSources).filter(id =>
    original.skillOverrides?.[id]?.mode !== 'bonus' && getSkillProfLevel(id, original) > getSkillProfLevel(id, next))
  const categories = [...ARMOR_PROFICIENCY_OPTIONS, ...WEAPON_PROFICIENCY_OPTIONS]
  const trainingName = (id, tr) => {
    const option = categories.find(o => o.value === id)
    return option ? tr(option.labelKey) : gameDataTextById(id, 'name', null, id)
  }
  const before = getSpellSlotTotals(original.classes)
  const after = getSpellSlotTotals(next.classes)
  const pools = getCharacterResourcePools(next)
  const resources = getCharacterResourcePools(original).flatMap(pool => {
    const remaining = pools.find(p => p.id === pool.id)?.total ?? 0
    const name = original.features.find(f => f.id === pool.id)?.name || gameDataTextById(pool.id, 'name', null, pool.id)
    return remaining === pool.total ? [] : [name + ' ' + delta(pool.total, remaining)]
  })
  const title = format($t('levelUp.remove'), { name: className(entry.classId) })
  const hp = c => c.hp.current + '/' + c.hp.max
  const spellAbility = c => c.spellcasting.ability ? abilityName(c.spellcasting.ability) : '—'
  $: losses = [
    ['combat.hitDice', lost(original.hitDice, next.hitDice).map(d => d.total + d.die)],
    ['wizard.skills', skills.filter(id => getSkillProfLevel(id, next) === 0).map(skillName)],
    ['wizard.expertise', skills.filter(id => getSkillProfLevel(id, original) === 2).map(skillName)],
    ['wizard.savingThrows', Object.keys(original.savingThrowProfs).filter(id => original.savingThrowProfs[id] && !next.savingThrowProfs[id]).map(abilityName)],
    ['combat.trainingWeapons', lost(original.weaponProficiencies, next.weaponProficiencies).map(id => trainingName(id, $t))],
    ['combat.trainingArmor', lost(original.armorProficiencies, next.armorProficiencies).map(id => trainingName(id, $t))],
    ['wizard.masteries', lost(original.weaponMasteries, next.weaponMasteries).map(id => gameDataText('weapons', id))],
    ['wizard.tool', lost(original.toolProficiencies, next.toolProficiencies).map(toolName)],
    ['wizard.languages', lost(languagesOf(original.languages), languagesOf(next.languages))],
    ['levelUp.lostFeatures', lost(original.features, next.features).map(f => f.name || gameDataTextById(f.id, 'name', null, f.id))],
    ['levelUp.lostChoices', Object.entries(original.featureChoices).flatMap(([key, values]) =>
      lost(values, next.featureChoices[key] ?? []).map(id => gameDataTextById(id, 'name', null, id)))],
    ['wizard.spells', original.spellcasting.spells.filter(s => !next.spellcasting.spells.some(other => other.id === s.id)).map(s => s.name || s.catalogId)],
  ].filter(([, values]) => values.length)

  function confirm() {
    if (updateCharacter(patch, original)) dispatch('save')
  }
</script>

<Modal {title} stale={original !== $character} on:close={cancel}>
  {#if entry.subclassId}<p>{gameDataText('subclasses', entry.subclassId)}</p>{/if}
  <dl>
    <dt>{$t('wizard.level')}</dt><dd>{delta(totalLevel(original), totalLevel(next))}</dd>
    <dt>{$t('combat.hpShort')}</dt><dd>{patch.hp ? delta(hp(original), hp(next)) : hp(original) + ' · ' + $t('levelUp.hpUnchanged')}</dd>
    {#each Object.keys(next.abilities) as id}
      {#if original.abilities[id] !== next.abilities[id]}
        <dt>{abilityName(id)}</dt><dd>{delta(original.abilities[id], next.abilities[id])}</dd>
      {/if}
    {/each}
    {#each ['speed', 'ac', 'initiativeBonus'] as key}
      {#if next[key] !== original[key]}
        <dt>{$t('combat.' + (key === 'initiativeBonus' ? 'initiative' : key))}</dt><dd>{delta(original[key], next[key])}</dd>
      {/if}
    {/each}
    {#if next.spellcasting.ability !== original.spellcasting.ability}
      <dt>{$t('wizard.spellAbility')}</dt><dd>{delta(spellAbility(original), spellAbility(next))}</dd>
    {/if}
    {#each before.slots as count, i}
      {#if count !== after.slots[i]}
        <dt>{$t('spells.slots')} · {i + 1}°</dt><dd>{delta(count, after.slots[i])}</dd>
      {/if}
    {/each}
    {#if before.pact && !after.pact}<dt>{$t('live.pact')} {before.pact.level}</dt><dd>{delta(before.pact.count, 0)}</dd>{/if}
    {#if resources.length}<dt>{$t('levelUp.resourceChanges')}</dt><dd>{resources.join(', ')}</dd>{/if}
  </dl>
  {#if losses.length}
    <h3>{$t('levelUp.lostBenefits')}</h3>
    <dl>{#each losses as [label, values]}<dt>{$t(label)}</dt><dd>{values.join(', ')}</dd>{/each}</dl>
  {/if}
  {#if patch.concentration === null}<p>{$t('levelUp.endFocus')}</p>{/if}
  {#if !grants || grants.legacy}<p class="note">{$t('levelUp.legacyGrants')}</p>{/if}
  <div class="actions">
    <button class="btn" type="button" on:click={cancel}>{$t('common.cancel')}</button>
    <button class="btn btn-danger" type="button" on:click={confirm}>{$t('common.delete')}</button>
  </div>
</Modal>

<style>
  dl { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); gap: 8px 14px; font-size: 14px; line-height: 1.4; }
  dt, .note { color: var(--text-muted); }
  dd { margin: 0; font-variant-numeric: tabular-nums; }
  h3 { font-size: 15px; margin: 16px 0 0; }
  .note { font-size: 13px; }
  .actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 16px; }
  .actions .btn { min-height: 44px; }
</style>
