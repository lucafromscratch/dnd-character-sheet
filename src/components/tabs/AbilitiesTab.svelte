<script>
  import { whole } from '../../lib/characterNumbers.js'
  import { useDice } from '../../stores/dice.js'
  import WeaponTrainingPanel from './WeaponTrainingPanel.svelte'
  import Choice from '../ui/Choice.svelte'
  import { character, updateCharacter, updateField } from '../../stores/character.js'
  import { ABILITIES, SKILLS } from '../../lib/dataAccess.js'
  import { abilityMod, formatMod, getSavingThrowMod, getSkillMod, getSkillProfLevel } from '../../lib/dndCalc.js'
  import { t, abilityName, skillName, gameDataSourceName, locale } from '../../i18n/index.js'
  import PanelEditToggle from '../ui/PanelEditToggle.svelte'
  import RuleIcon from '../ui/RuleIcon.svelte'

  const openDice = useDice()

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
  <section class="card stat-panel" aria-labelledby="ability-title">
    <header class="row panel-heading">
      <h2 class="section-title" id="ability-title">{$t('abilities.title')}</h2>
      <PanelEditToggle editing={editingAbilities} on:toggle={(event) => editingAbilities = event.detail} />
    </header>
    {#if editingAbilities}<p>{$t('abilities.abilityPanelHint')}</p>{/if}

    <div class="ability-list" class:editing={editingAbilities}>
      {#each ABILITIES as ab}
        {@const abilityLabel = abilityName(ab.id, $locale)}
        {@const savingThrow = formatMod(getSavingThrowMod(ab.id, c))}
        {@const proficient = c.savingThrowProfs[ab.id]}
        <div class="ability-row">
          <span class="ability-icon"><RuleIcon type={ab.id} size={26} /></span>
          <span class="ability-name">{abilityLabel}</span>
          {#if editingAbilities}
            <input
              type="number" min="0" max="20"
              class="ability-score-input"
              aria-label={`${abilityLabel} — ${$t('abilities.score')}`}
              value={c.abilities[ab.id]}
              on:change={(event) => updateField(`abilities.${ab.id}`, whole(Number(event.currentTarget.value), 0, 20))}
            />
            <button
              class="saving-toggle"
              on:click={() => updateField(`savingThrowProfs.${ab.id}`, !c.savingThrowProfs[ab.id])}
              aria-label={`${$t('abilities.savingThrow')} ${abilityLabel}`}
              aria-pressed={proficient}
              title={$t('abilities.savingThrow')}
            >
              <span class="saving-dot" class:filled={proficient} aria-hidden="true"></span>
              {$t('abilities.savingThrowShort')} {savingThrow}
            </button>
          {:else}
            <span class="ability-score" title={$t('abilities.score')}>
              <span class="visually-hidden">{$t('abilities.score')}</span>{c.abilities[ab.id]}
            </span>
            <button type="button" class="ability-mod rollable" aria-haspopup="dialog"
              aria-label={$t('dice.ability') + ' · ' + abilityLabel + ' ' + formatMod(abilityMod(c.abilities[ab.id]))}
              on:click={() => openDice({ kind: 'ability', ability: ab.id, name: abilityLabel })}>
              <span class="die-mark"><RuleIcon type="dice" size={14} /></span>
              <svg aria-hidden="true" viewBox="0 0 52 54">
                <path d="M26 2Q35 6 50 6V25Q50 42 26 52Q2 42 2 25V6Q17 6 26 2Z" />
              </svg>
              <span class="visually-hidden">{$t('abilities.modifier')}</span>{formatMod(abilityMod(c.abilities[ab.id]))}
            </button>
            <button type="button" class="saving-display rollable" class:proficient aria-haspopup="dialog"
              aria-label={$t('dice.save') + ' · ' + abilityLabel + ' ' + savingThrow + ' · ' + $t(proficient ? 'abilities.proficient' : 'abilities.notProficient')}
              on:click={() => openDice({ kind: 'save', ability: ab.id, name: abilityLabel })}>
              <span class="saving-dot" class:filled={proficient} aria-hidden="true"></span>
              <span class="visually-hidden">{proficient ? $t('abilities.proficient') : $t('abilities.notProficient')}</span>
              <span class="save-label">{$t('abilities.savingThrow')}</span>
              <span class="save-short" aria-hidden="true">{$t('abilities.savingThrowShort')}</span>
              <strong>{savingThrow}</strong><RuleIcon type="dice" size={15} />
            </button>
          {/if}
        </div>
      {/each}
    </div>
  </section>

  <section class="card stat-panel" aria-labelledby="skill-title">
    <header class="row panel-heading">
      <h2 class="section-title" id="skill-title">{$t('abilities.skills')}</h2>
      <PanelEditToggle editing={editingSkills} on:toggle={(event) => editingSkills = event.detail} />
    </header>
    {#if editingSkills}<p>{$t('abilities.skillOverrideHint')}</p>{/if}

    <div class="skill-groups" class:editing={editingSkills}>
    {#each ABILITIES as ab}
      {#if skillsByAbility[ab.id].length > 0}
        <section class="skill-group">
          <h3><RuleIcon type={ab.id} size={18} /> {abilityName(ab.id, $locale)}</h3>
          {#each skillsByAbility[ab.id] as skill}
            {@const mod = getSkillMod(skill.id, ab.id, c)}
            {@const prof = getSkillProfLevel(skill.id, c)}
            {@const mode = skillMode(c.skillOverrides?.[skill.id])}
            {@const sources = (c.skillProfSources?.[skill.id] || []).map(source => gameDataSourceName(source.source, $locale, c)).join(', ')}
            {@const skillLabel = skillName(skill.id, $locale)}
            {@const proficiency = prof === 2 ? $t('abilities.expertise') : prof === 1 ? $t('abilities.proficient') : $t('abilities.notProficient')}
            <div class="skill-row" class:editing={editingSkills} class:proficient={prof > 0}>
              <div class="skill-name-wrap">
                <span class="dot-toggle" class:filled={prof === 1} class:expert={prof === 2}
                  title={prof && sources && mode === 'auto' ? `${proficiency} · ${$t('abilities.grantedBy')}: ${sources}` : proficiency}>
                  <span class="visually-hidden">{proficiency}</span>
                </span>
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
                <button type="button" class="skill-mod rollable" aria-haspopup="dialog"
                  aria-label={$t('dice.skill') + ' · ' + skillLabel + ' ' + formatMod(mod)}
                  on:click={() => openDice({ kind: 'skill', ability: ab.id, skill: skill.id, name: skillLabel })}>
                  <RuleIcon type="dice" size={16} /> {formatMod(mod)}
                </button>
              {/if}
            </div>
          {/each}
        </section>
      {/if}
    {/each}
    </div>
  </section>
  <WeaponTrainingPanel />
</div>

<style>
  .grid-abilities {
    --rule: color-mix(in srgb, var(--border) 72%, var(--surface));
    display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px;
    font-variant-numeric: tabular-nums;
  }
  .stat-panel { padding: 14px 18px; min-width: 0; container-type: inline-size; }
  .panel-heading { gap: 12px; margin-bottom: 8px; }
  .panel-heading::after {
    content: ''; flex: 1; height: 1px; background: linear-gradient(90deg, var(--border), var(--rule));
  }
  .panel-heading :global(.panel-edit-toggle) { order: 1; }
  .panel-heading .section-title { margin: 0; }
  .stat-panel > p { margin: 8px 0; font-size: 13px; line-height: 1.4; color: var(--text-muted); }
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

  .rollable { border: 0; cursor: pointer; color: var(--ink); background: transparent; padding: 0; font: inherit; }
  .rollable:hover { background: var(--selected-bg); }
  .die-mark { position: absolute; top: -4px; right: -3px; display: grid; background: var(--surface); border-radius: 50%; }
  button.skill-mod { display: flex; gap: 6px; justify-content: center; align-items: center; min-width: 62px; min-height: 36px; }
  button.saving-display { min-height: 34px; justify-self: start; text-align: left; }
  @media (max-width: 1139px) { button.saving-display { justify-self: center; } }
  .ability-list { display: grid; }
  .ability-row {
    display: grid; align-items: center; grid-template-columns: 36px minmax(0, 1fr) auto 54px;
    grid-template-areas: 'icon name score mod' 'icon save score mod';
    column-gap: 12px; row-gap: 3px; padding: 10px 0;
  }
  .ability-row + .ability-row { border-top: 1px solid var(--rule); }
  .ability-icon { grid-area: icon; display: grid; place-items: center; color: var(--ink); }
  .ability-name { grid-area: name; align-self: end; font-weight: 650; font-size: 15px; overflow-wrap: anywhere; }
  .ability-score { grid-area: score; font-size: 18px; font-weight: 600; }
  .ability-mod {
    grid-area: mod; position: relative; isolation: isolate; display: grid; place-items: center;
    width: 52px; height: 54px; padding-bottom: 4px; color: var(--ink); font-size: 22px; font-weight: 700;
  }
  .ability-mod svg {
    position: absolute; inset: 0; width: 100%; height: 100%; z-index: -1;
    fill: color-mix(in srgb, var(--accent) 10%, var(--surface));
    stroke: color-mix(in srgb, var(--accent) 54%, var(--surface)); stroke-width: 1.5; stroke-linejoin: round;
  }
  .saving-display, .saving-toggle { grid-area: save; display: flex; align-items: center; gap: 5px; font-size: 12px; }
  .saving-display { align-self: start; color: var(--text-muted); }
  .save-short { display: none; }
  .saving-dot {
    flex: none; width: 12px; height: 12px;
    border: 2px solid var(--border-strong); border-radius: 50%;
  }
  .saving-dot:not(.filled), .dot-toggle:not(.filled, .expert) { border-color: color-mix(in srgb, var(--text-muted) 50%, var(--border-strong)); }
  .saving-dot.filled { background: var(--accent); border-color: var(--accent); }
  .saving-display.proficient, .skill-row.proficient .skill-mod { color: var(--ink); }
  .editing .ability-row { grid-template-columns: minmax(0, 1fr) auto auto; grid-template-areas: 'name score save'; padding: 12px 0; gap: 8px; }
  .editing .ability-name { align-self: center; }
  .editing .ability-icon { display: none; }
  .ability-score-input { grid-area: score; width: 64px; text-align: center; font: 700 16px var(--font-heading); padding: 4px; }
  .saving-toggle {
    justify-content: center; min-height: 40px; padding: 5px 8px; border: 1px solid var(--border); border-radius: var(--radius-sm);
    background: var(--surface); color: var(--text); cursor: pointer; font-family: inherit; font-weight: 600;
  }
  .saving-toggle[aria-pressed=true] { border-color: var(--accent); background: var(--selected-bg); }

  @container (min-width: 504px) {
    .skill-groups:not(.editing) { columns: 2; column-gap: 32px; }
    .skill-group { break-inside: avoid; }
  }
  .skill-group { padding: 8px 0 4px; }
  .skill-group h3 {
    display: flex; align-items: center; gap: 8px; margin: 0 0 4px;
    color: var(--ink); font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .07em;
  }
  .skill-row {
    display: flex; justify-content: space-between; align-items: center; gap: 8px;
    min-height: 38px; padding: 4px 0;
  }
  .skill-row + .skill-row { border-top: 1px solid var(--rule); }
  .skill-name-wrap { display: flex; align-items: center; gap: 9px; min-width: 0; font-size: 14px; overflow-wrap: anywhere; }
  .skill-name-wrap .dot-toggle { --pip-static: 13px; cursor: default; }
  .skill-name-wrap .dot-toggle.expert::after { font-size: 8px; color: var(--accent-text); }
  .expert-badge { flex: 0 0 auto; padding: 2px 5px; border: 1px solid #ad8034; border-radius: 4px; background: #ffe2a2; color: #543806; font: 700 10px/1.2 var(--font-body); }
  .skill-mod { min-width: 40px; text-align: center; padding: 3px; border-radius: var(--radius-sm); font: 600 15px var(--font-heading); }
  .proficient .skill-mod { background: var(--selected-bg); font-weight: 700; }
  .skill-row.editing { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 62%); padding: 8px 0; }
  .skill-editor { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 6px; min-width: 0; }
  .skill-row.editing:has(:global(.tile)) { grid-template-columns: minmax(0, 1fr); }
  .skill-editor input { width: 64px; min-height: 36px; padding: 3px; text-align: center; font: 600 13px var(--font-heading); }

  @media (min-width: 1140px) {
    .grid-abilities { grid-template-columns: 34% minmax(0, 1fr); align-items: start; }
  }
  /* Le tessere restano in due righe anche quando la barra laterale sottrae spazio. */
  @media (max-width: 1139px) {
    .ability-list { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
    .ability-row, .editing .ability-row {
      grid-template-columns: auto auto; grid-template-areas: 'icon name' 'score mod' 'save save';
      gap: 4px 8px; padding: 10px 2px; justify-content: center; justify-items: center;
      border: 1px solid var(--rule); border-radius: var(--radius);
      background: color-mix(in srgb, var(--accent) 3%, var(--surface));
    }
    .ability-name { font-size: 14px; align-self: center; text-align: center; }
    .ability-icon :global(svg) { width: 20px; height: 20px; }
    .ability-score { justify-self: end; }
    .ability-mod { justify-self: start; }
    .editing .ability-row { grid-template-areas: 'name name' 'score score' 'save save'; }
  }
  @media (max-width: 600px) {
    .stat-panel { padding: 11px; }
    .ability-row { grid-template-areas: 'icon icon' 'name name' 'score mod' 'save save'; }
    .ability-name { font-size: 12px; }
    .ability-mod { width: 44px; height: 46px; font-size: 20px; }
    .ability-score { font-size: 16px; }
    .save-short { display: inline; }
    .save-label { position: absolute; clip-path: inset(50%); }
    .skill-row.editing { grid-template-columns: minmax(0, 1fr); padding: 7px 0; }
    .skill-row { min-height: 44px; }
    .skill-editor { width: 100%; }
    .skill-editor input { min-height: 40px; width: 70px; }
  }
  @media (max-width: 359px) {
    .ability-list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
</style>
