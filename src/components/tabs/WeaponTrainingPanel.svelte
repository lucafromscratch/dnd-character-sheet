<script>
  import RuleIcon from '../ui/RuleIcon.svelte'
  import { character, updateCharacter } from '../../stores/character.js'
  import { characterLabel } from '../../lib/characterCatalog.js'
  import { masteryHint } from '../../lib/sheetFeatures.js'
  import { getClass, getClassLevelValue, getWeapon } from '../../lib/dataAccess.js'
  import { WEAPONS, normalizeWeaponProficiencies, normalizeArmorProficiencies, WEAPON_PROFICIENCY_OPTIONS, ARMOR_PROFICIENCY_OPTIONS, weaponsFromCategories } from '../../lib/proficiencies.js'
  import { t, gameDataText, locale } from '../../i18n/index.js'
  import PanelEditToggle from '../ui/PanelEditToggle.svelte'
  import Benefit from '../ui/Benefit.svelte'
  import MultiSelectPicker from '../ui/MultiSelectPicker.svelte'

  let editing = false
  $: c = $character
  $: weaponCategories = normalizeWeaponProficiencies(c.weaponProficiencies || [])
  $: armorCategories = normalizeArmorProficiencies(c.armorProficiencies || [])
  $: weaponIds = weaponsFromCategories(weaponCategories)
  // Weapon Mastery is a per-level column of the class table (3 → 4 → 5 → 6).
  $: masteryLimit = Math.max(
    (c.classes || []).reduce((total, entry) => {
      const perLevel = getClassLevelValue(entry.classId, entry.level, 'weaponMastery')
      return total + (perLevel ?? getClass(entry.classId)?.weaponMasteryChoices ?? 0)
    }, 0),
    (c.weaponMasteries || []).length,
  )
  $: weaponOptions = WEAPON_PROFICIENCY_OPTIONS.map(option => ({ value: option.value, label: $t(option.labelKey) }))
  $: armorOptions = ARMOR_PROFICIENCY_OPTIONS.map(option => ({ value: option.value, label: $t(option.labelKey) }))
  $: masteryOptions = WEAPONS.filter(weapon => weaponIds.includes(weapon.id)).map(weapon => ({
    value: weapon.id,
    label: gameDataText('weaponMasteries', weapon.id, 'name', $locale),
    reference: { type: 'weapon', id: weapon.id },
    detail: gameDataText('masteryRules', weapon.mastery, 'name', $locale),
  }))
  $: weaponSummary = weaponCategories.map(category => $t(`combat.${category === 'simple' ? 'simpleWeapons' : 'martialWeapons'}`))
  $: armorSummary = armorCategories.map(category => $t(`combat.armor_${category}`))
  $: masterySummary = (c.weaponMasteries || []).map(id => getWeapon(id) ?? { id })

  const setWeaponProficiencies = (event) => {
    const selected = event.detail
    updateCharacter({
      weaponProficiencies: selected,
      weaponMasteries: (c.weaponMasteries || []).filter(id => !getWeapon(id) || selected.includes(getWeapon(id).category)),
    })
  }
  const setArmorProficiencies = (event) => updateCharacter({ armorProficiencies: event.detail })
  const setWeaponMasteries = (event) => updateCharacter({ weaponMasteries: event.detail })
</script>

<section class="card weapon-training" aria-labelledby="weapon-training-title">
  <header class="row panel-head">
    <h2 id="weapon-training-title" class="section-title">{$t('combat.weaponTraining')}</h2>
    <PanelEditToggle {editing} on:toggle={event => editing = event.detail} />
  </header>
  {#each [
    { icon: 'sword', title: $t('combat.trainingWeapons'), summary: weaponSummary, label: $t('combat.weaponProficiency'), value: weaponCategories, options: weaponOptions, change: setWeaponProficiencies },
    { icon: 'shield', title: $t('combat.trainingArmor'), summary: armorSummary, label: $t('combat.armorProficiency'), value: armorCategories, options: armorOptions, change: setArmorProficiencies },
  ] as group}
    <div class="training-row" class:editing>
      <h3><RuleIcon type={group.icon} size={18} />{group.title}</h3>
      {#if editing}
        <MultiSelectPicker compact label={group.label} value={group.value} options={group.options} on:change={group.change} />
      {:else}
        <span>{group.summary.join(' · ') || $t('combat.notSpecified')}</span>
      {/if}
    </div>
  {/each}
  {#if masteryLimit > 0}
    <div class="training-row mastery">
      <h3><RuleIcon type="feat" size={18} />{$t('combat.trainingMastery')} · {masterySummary.length}/{masteryLimit}</h3>
      {#if editing}
        <MultiSelectPicker label={$t('combat.weaponMasteries')} value={c.weaponMasteries || []} options={masteryOptions} maxSelections={masteryLimit} searchPlaceholder={$t('common.searchOptions')} on:change={setWeaponMasteries} />
      {:else}
        {#each masterySummary as weapon}
          {#if weapon.mastery}
            <Benefit reference={{ type: 'rule', id: weapon.mastery }} title={characterLabel(c, 'weapons', weapon.id) + ' · ' + gameDataText('masteryRules', weapon.mastery, 'name', $locale)}
              summary={masteryHint(weapon.mastery, $t)}
              description={gameDataText('masteryRules', weapon.mastery, 'description', $locale)} />
          {:else}
            <strong>{characterLabel(c, 'weapons', weapon.id)}</strong>
          {/if}
        {:else}
          <span>{$t('combat.noWeaponMasteries')}</span>
        {/each}
      {/if}
    </div>
  {/if}
</section>

<style>
  .weapon-training { grid-column: 1 / -1; padding: 14px 18px; container-type: inline-size; }
  header::after { content: ''; flex: 1; height: 1px; background: var(--border); }
  header :global(.panel-edit-toggle) { order: 1; }
  .training-row { display: grid; grid-template-columns: 112px minmax(0,1fr); align-items: baseline; gap: 10px; padding-block: 12px; font-size: 14px; line-height: 1.5; overflow-wrap: anywhere; }
  .training-row + .training-row { border-top: 1px solid var(--rule); }
  .training-row:last-child { padding-bottom: 4px; }
  .editing, .mastery { grid-template-columns: minmax(0,1fr); }
  h3 { margin: 0; display: flex; align-items: center; gap: 7px; color: var(--ink); font-size: 14px; }
  @container (min-width: 680px) {
    .mastery { grid-template-columns: repeat(auto-fit, minmax(260px,1fr)); align-items: start; gap: 12px 24px; }
    .mastery h3, .mastery :global(.multi-picker) { grid-column: 1 / -1; }
    .mastery :global(.benefit + .benefit) { border-top: 0; padding-top: 0; }
  }
  @container (max-width: 350px) { .training-row { grid-template-columns: minmax(0,1fr); gap: 6px; } }
  @media (max-width: 600px) { .weapon-training { padding: 11px; } }
</style>
