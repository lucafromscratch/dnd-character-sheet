<script>
  import Choice from '../ui/Choice.svelte'
  import { character, updateCharacter, updateField } from '../../stores/character.js'
  import { ABILITIES, SKILLS } from '../../lib/dataAccess.js'
  import { abilityMod, formatMod, getSavingThrowMod, getSkillMod, getSkillProfLevel } from '../../lib/dndCalc.js'
  import { t, abilityName, skillName, gameDataSourceName, locale } from '../../i18n/index.js'
  import PanelEditToggle from '../ui/PanelEditToggle.svelte'

  $: c = $character
  $: skillsByAbility = ABILITIES.reduce((acc, ab) => {
    acc[ab.id] = SKILLS.filter(skill => skill.ability === ab.id)
    return acc
  }, {})

  let editingAbilities = false
  let editingSkills = false

  const skillMode = (override) => {
    if (!override) return 'auto'
    return override.mode === 'bonus' ? 'manual' : String(override.level)
  }

  const setSkillMode = (skill, mode) => {
    const next = { ...(c.skillOverrides || {}) }
    if (mode === 'auto') {
      delete next[skill.id]
    } else if (mode === 'manual') {
      next[skill.id] = { mode: 'bonus', value: getSkillMod(skill.id, skill.ability, c) }
    } else {
      next[skill.id] = { mode: 'proficiency', level: Number(mode) }
    }
    updateCharacter({ skillOverrides: next })
  }

  const setSkillBonus = (skill, value) => {
    const parsed = Number(value)
    if (!Number.isFinite(parsed)) return
    updateCharacter({
      skillOverrides: {
        ...(c.skillOverrides || {}),
        [skill.id]: { mode: 'bonus', value: Math.max(-20, Math.min(30, parsed)) },
      },
    })
  }
</script>

<div class="grid-abilities">
  <section class="card stat-panel">
    <header class="row panel-heading">
      <div>
        <div class="section-title">{$t('abilities.title')}</div>
        <p>{$t('abilities.abilityPanelHint')}</p>
      </div>
      <PanelEditToggle editing={editingAbilities} on:toggle={(event) => editingAbilities = event.detail} />
    </header>

    <div class="ability-list">
      {#each ABILITIES as ab}
        {@const abilityLabel = abilityName(ab.id, $locale)}
        <div class="ability-row">
          <span class="ability-name">{abilityLabel}</span>
          {#if editingAbilities}
            <input
              type="number" min="0" max="20"
              class="ability-score-input"
              aria-label={`${abilityLabel} — {$t('abilities.score')}`}
              value={c.abilities[ab.id]}
              on:change={(event) => updateField(`abilities.${ab.id}`, Math.max(0, Math.min(20, Number(event.currentTarget.value))))}
            />
            <button
              class="saving-toggle"
              on:click={() => updateField(`savingThrowProfs.${ab.id}`, !c.savingThrowProfs[ab.id])}
              aria-label={`${$t('abilities.savingThrow')} ${abilityLabel}`}
              aria-pressed={c.savingThrowProfs[ab.id]}
              title={$t('abilities.savingThrow')}
            >
              <span class="saving-dot" class:filled={c.savingThrowProfs[ab.id]} aria-hidden="true"></span>
              {formatMod(getSavingThrowMod(ab.id, c))}
            </button>
          {:else}
            <span class="ability-score">{c.abilities[ab.id]}</span>
            <span class="ability-mod">{formatMod(abilityMod(c.abilities[ab.id]))}</span>
            <span class="saving-display" title={$t('abilities.savingThrow')}>
              <span class="saving-dot" class:filled={c.savingThrowProfs[ab.id]} aria-hidden="true"></span>
              {$t('abilities.savingThrow')} {formatMod(getSavingThrowMod(ab.id, c))}
            </span>
          {/if}
        </div>
      {/each}
    </div>
  </section>

  <section class="card stat-panel">
    <header class="row panel-heading">
      <div>
        <div class="section-title">{$t('abilities.skills')}</div>
        <p>{$t('abilities.skillOverrideHint')}</p>
      </div>
      <PanelEditToggle editing={editingSkills} on:toggle={(event) => editingSkills = event.detail} />
    </header>

    <div class="skill-groups">
    {#each ABILITIES as ab}
      {#if skillsByAbility[ab.id].length > 0}
        <section class="skill-group">
          <h3>{abilityName(ab.id, $locale)}</h3>
          {#each skillsByAbility[ab.id] as skill}
            {@const mod = getSkillMod(skill.id, ab.id, c)}
            {@const prof = getSkillProfLevel(skill.id, c)}
            {@const mode = skillMode(c.skillOverrides?.[skill.id])}
            {@const sources = (c.skillProfSources?.[skill.id] || []).map(source => gameDataSourceName(source.source, $locale, c)).join(', ')}
            {@const skillLabel = skillName(skill.id, $locale)}
            <div class="skill-row" class:editing={editingSkills}>
              <div class="skill-name-wrap">
                <span class="dot-toggle {prof === 1 ? 'filled' : ''} {prof === 2 ? 'expert' : ''}" title={prof === 2 ? $t('abilities.expertise') : sources ? `${$t('abilities.grantedBy')}: ${sources}` : $t('abilities.notProficient')}></span>
                <span>{skillLabel}</span>
                {#if prof === 2}<span class="expert-badge">{$t('abilities.expertBadge')}</span>{/if}
              </div>
              {#if editingSkills}
                <div class="skill-editor">
                  <Choice compact label={skillLabel + ' · ' + $t('abilities.proficiencyMode')} value={mode}
                    options={[
                      { value: 'auto', label: $t('abilities.automatic') },
                      { value: '0', label: $t('abilities.notProficient') },
                      { value: '1', label: $t('abilities.proficient') },
                      { value: '2', label: $t('abilities.expertise') },
                      { value: 'manual', label: $t('abilities.manualValue') },
                    ]}
                    on:change={event => setSkillMode(skill, event.detail)} />
                  {#if mode === 'manual'}
                    <input
                      type="number" min="-20" max="30" step="1"
                      value={c.skillOverrides[skill.id].value}
                      on:change={(event) => setSkillBonus(skill, event.currentTarget.value)}
                      aria-label={`${skillLabel} — ${$t('abilities.manualBonus')}`}
                    />
                  {:else}
                    <span class="skill-mod">{formatMod(mod)}</span>
                  {/if}
                </div>
              {:else}
                <span class="skill-mod">{formatMod(mod)}</span>
              {/if}
            </div>
          {/each}
        </section>
      {/if}
    {/each}
    </div>
  </section>
</div>

<style>
  .stat-panel { padding: 14px; min-width: 0; }
  .panel-heading { justify-content: space-between; gap: 10px; margin-bottom: 10px; }
  .panel-heading .section-title { margin: 0 0 3px; }
  .panel-heading p { margin: 0; font-size: 11px; color: var(--text-muted); }
  .ability-list { display: flex; flex-direction: column; }
  .ability-row { display: grid; grid-template-columns: 1fr auto auto; align-items: center; gap: 10px; padding: 10px 2px; border-bottom: 1px dotted var(--border); }
  .ability-name { font-size: 13px; font-weight: 600; }
  .ability-score { font: 700 19px var(--font-heading); min-width: 26px; text-align: center; }
  .ability-mod { color: var(--accent); font: 700 18px var(--font-heading); min-width: 32px; text-align: center; }
  .saving-display { grid-column: 1 / -1; font-size: 11px; color: var(--text-muted); }
  .ability-score-input { width: 64px; text-align: center; font: 700 16px var(--font-heading); }
  .saving-toggle { display: inline-flex; align-items: center; gap: 7px; border: 0; background: transparent; color: var(--text); cursor: pointer; font: 600 12px var(--font-heading); }
  .saving-dot { display: inline-block; box-sizing: border-box; flex: 0 0 var(--pip-static); width: var(--pip-static); height: var(--pip-static); min-width: var(--pip-static); aspect-ratio: 1 / 1; border: 2px solid var(--border-strong); border-radius: 50%; background: transparent; }
  .saving-dot.filled { background: var(--accent); border-color: var(--accent); }
  .saving-display { display: inline-flex; align-items: center; gap: 6px; }
  @media (min-width: 700px) { .skill-groups { columns: 2; column-gap: 28px; } .skill-group { break-inside: avoid; } }
  .skill-group { padding: 9px 0 3px; border-top: 1px solid var(--border); }
  .skill-group h3 { margin: 0 0 4px; color: var(--text-muted); font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; }
  .skill-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; min-height: 38px; padding: 3px 0; border-bottom: 1px dotted var(--border); }
  .skill-name-wrap { display: flex; align-items: center; gap: 8px; min-width: 0; font-size: 13px; }
  .skill-name-wrap .dot-toggle { flex: 0 0 var(--pip-static); width: var(--pip-static); height: var(--pip-static); min-width: var(--pip-static); cursor: default; }
  .skill-name-wrap .dot-toggle.expert::after { font-size: 7px; }
  .expert-badge { flex: 0 0 auto; padding: 2px 5px; border: 1px solid #8e6422; border-radius: 4px; background: #f1d17b; color: #34230b; font: 700 9px/1.2 Arial, sans-serif; letter-spacing: .03em; text-transform: uppercase; }
  .skill-row.editing { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 62%); padding: 8px 0; }
  .skill-editor { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 6px; min-width: 0; }
  .skill-row.editing:has(:global(.tile)) { grid-template-columns: minmax(0, 1fr); }
  .skill-editor input { width: 58px; min-height: 32px; padding: 3px; text-align: center; font: 600 13px var(--font-heading); }
  .skill-mod { min-width: 30px; text-align: right; font: 600 14px var(--font-heading); }
  /* Telefono e tablet: le caratteristiche diventano tessere 3×2 */
  @media (max-width: 899px) {
    .ability-list { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
    .ability-row { display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 10px 4px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface-2); text-align: center; }
    .ability-name { order: 1; font-size: 12px; }
    .ability-mod { order: 2; min-width: 0; font-size: 26px; }
    .ability-score { order: 3; min-width: 0; font-size: 13px; color: var(--text-muted); }
    .saving-display, .saving-toggle { order: 4; font-size: 10.5px; justify-content: center; }
  }
  @media (max-width: 600px) {
    .stat-panel { padding: 11px; }
    .skill-row.editing { grid-template-columns: minmax(0, 1fr); padding: 7px 0; }
    .skill-row { min-height: 44px; }
    .skill-editor { width: 100%; }
    .skill-editor input { min-height: 40px; width: 70px; }
  }
</style>
