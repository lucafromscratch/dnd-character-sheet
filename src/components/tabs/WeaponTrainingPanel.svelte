<script>
  import { character, updateCharacter } from '../../stores/character.js'
  import { characterLabel } from '../../lib/characterCatalog.js'
  import { getClass, getClassLevelValue, getWeapon } from '../../lib/dataAccess.js'
  import { WEAPONS, normalizeWeaponProficiencies, normalizeArmorProficiencies, WEAPON_PROFICIENCY_OPTIONS, ARMOR_PROFICIENCY_OPTIONS, weaponsFromCategories } from '../../lib/proficiencies.js'
  import { t, gameDataText, locale } from '../../i18n/index.js'
  import InfoRow from '../ui/InfoRow.svelte'
  import MultiSelectPicker from '../ui/MultiSelectPicker.svelte'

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
  <h3 id="weapon-training-title" class="section-title">{$t('combat.weaponTraining')}</h3>

  <div class="weapon-training-grid">
    <div class="training-control">
      <div class="training-heading">
        <strong>{$t('combat.weaponProficiency')}</strong>
        <MultiSelectPicker label={$t('combat.weaponProficiency')} value={weaponCategories} options={weaponOptions} searchPlaceholder={$t('common.searchOptions')} iconOnly on:change={setWeaponProficiencies} />
      </div>
      <div class="selection-list">
        {#if weaponSummary.length}
          {#each weaponSummary as weapon}<div class="selection-card"><strong>{weapon}</strong></div>{/each}
        {:else}
          <span class="weapon-training-empty">{$t('combat.notSpecified')}</span>
        {/if}
      </div>
    </div>

    <div class="training-control">
      <div class="training-heading">
        <strong>{$t('combat.armorProficiency')}</strong>
        <MultiSelectPicker label={$t('combat.armorProficiency')} value={armorCategories} options={armorOptions} searchPlaceholder={$t('common.searchOptions')} iconOnly on:change={setArmorProficiencies} />
      </div>
      <div class="selection-list">
        {#if armorSummary.length}
          {#each armorSummary as armor}<div class="selection-card"><strong>{armor}</strong></div>{/each}
        {:else}
          <span class="weapon-training-empty">{$t('combat.notSpecified')}</span>
        {/if}
      </div>
    </div>

    {#if masteryLimit > 0}
      <div class="training-control mastery-control">
        <div class="training-heading">
          <strong>{$t('combat.weaponMasteries')}</strong>
          <MultiSelectPicker label={$t('combat.weaponMasteries')} value={c.weaponMasteries || []} options={masteryOptions} maxSelections={masteryLimit} searchPlaceholder={$t('common.searchOptions')} iconOnly on:change={setWeaponMasteries} />
        </div>
        <div class="selection-list mastery-list">
          {#if masterySummary.length}
            {#each masterySummary as weapon}
              <div class="selection-card">
                {#if weapon.mastery}
                  <InfoRow title={characterLabel(c, 'weapons', weapon.id) + ' · ' + gameDataText('masteryRules', weapon.mastery, 'name', $locale)}
                    description={gameDataText('masteryRules', weapon.mastery, 'description', $locale)} />
                {:else}
                  <strong>{characterLabel(c, 'weapons', weapon.id)}</strong>
                {/if}
              </div>
            {/each}
          {:else}
            <span class="weapon-training-empty">{$t('combat.noWeaponMasteries')}</span>
          {/if}
        </div>
      </div>
    {/if}
  </div>
</section>

<style>
  .weapon-training { container-type:inline-size; padding:12px 14px; }
  .weapon-training > .section-title { margin:0 0 10px; line-height:1.25; }
  .weapon-training-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px 14px; align-items:start; }
  .training-control { min-width:0; display:grid; align-content:start; gap:6px; }
  .training-heading { display:flex; align-items:center; justify-content:space-between; gap:6px; min-height:30px; }
  .training-heading > strong { font-size:12px; line-height:1.25; }
  .mastery-control { grid-column:1 / -1; padding-top:9px; border-top:1px solid var(--border); }
  .selection-list { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px; }
  /* Voce di sola lettura: nessun bordo/sfondo da pulsante, solo un segno laterale. */
  .selection-card { display:flex; align-items:center; min-width:0; min-height:0; padding:3px 0 3px 10px; border:0; border-left:3px solid color-mix(in srgb, var(--accent) 55%, var(--border)); border-radius:0; background:transparent; color:var(--text); font-size:14px; line-height:1.3; }
  .selection-card strong { min-width:0; overflow-wrap:anywhere; font-weight:700; }
  .mastery-list { grid-template-columns:repeat(3,minmax(0,1fr)); }
  .weapon-training-empty { grid-column:1/-1; color:var(--text-muted); font-size:11px; line-height:1.3; }
  @container (max-width:520px) { .mastery-list { grid-template-columns:repeat(2,minmax(0,1fr)); } }
  @container (max-width:380px) { .weapon-training-grid { grid-template-columns:1fr; gap:9px; } .mastery-control { grid-column:auto; } .mastery-list { grid-template-columns:repeat(2,minmax(0,1fr)); } }
</style>
