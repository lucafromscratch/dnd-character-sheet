<script>
  import { character, updateField, updateCharacter } from '../../stores/character.js'
  import { rechargeAfterRest } from '../../lib/resources.js'
  import { characterLabel } from '../../lib/characterCatalog.js'
  import { CONDITIONS } from '../../lib/dataAccess.js'
  import { abilityMod } from '../../lib/dndCalc.js'
  import { t, format, gameDataText, locale } from '../../i18n/index.js'
  import AttacksPanel from './AttacksPanel.svelte'
  import WeaponTrainingPanel from './WeaponTrainingPanel.svelte'
  import Modal from '../ui/Modal.svelte'
  import Toggle from '../ui/Toggle.svelte'
  import HpBar from '../ui/HpBar.svelte'
  import PanelEditToggle from '../ui/PanelEditToggle.svelte'
  import { distanceUnit } from '../../stores/distance.js'
  import { formatDistance, distanceToFeet, feetToDistanceNumber } from '../../lib/distance.js'

  $: c = $character
  $: activeConditions = c.conditions.map(id => ({ id, name: characterLabel(c, 'conditions', id) }))
  $: hitDiceByType = [...new Set(c.hitDice.map(die => die.die))].map(dieType => {
    const matchingDice = c.hitDice.filter(die => die.die === dieType)
    return {
      die: dieType,
      current: matchingDice.reduce((sum, die) => sum + die.current, 0),
      total: matchingDice.reduce((sum, die) => sum + die.total, 0),
      index: c.hitDice.findIndex(die => die.die === dieType && die.current > 0),
    }
  })
  let hpChange = 0
  let hpAmount = 1
  let hpCritical = false
  let hpNotice = ''
  let restModal = ''
  let restMessage = ''
  let editingCombatStats = false
  let showConditionPicker = false
  let showHitDieRollModal = false
  let pendingHitDieIndex = -1
  let hitDieRollValue = 1

  const CONDITION_COLORS = {
    blinded: '#64748b',
    charmed: '#a855f7',
    deafened: '#0891b2',
    frightened: '#ea580c',
    grappled: '#2563eb',
    incapacitated: '#475569',
    invisible: '#7c3aed',
    paralyzed: '#dc2626',
    petrified: '#78716c',
    poisoned: '#16a34a',
    prone: '#ca8a04',
    restrained: '#0f766e',
    stunned: '#db2777',
    unconscious: '#374151',
  }

  const adjustHp = (delta) => {
    if (delta > 0) {
      const next = Math.min(c.hp.max, c.hp.current + delta)
      updateCharacter({
        hp: { ...c.hp, current: next },
        ...(c.hp.current === 0 && next > 0 ? { deathSaves: { successes: 0, failures: 0 } } : {}),
      })
      hpNotice = ''
      return
    }

    const damage = Math.abs(delta)
    const tempBefore = Math.max(0, Number(c.hp.temp) || 0)
    const absorbed = Math.min(tempBefore, damage)
    const hpDamage = damage - absorbed
    const currentBefore = Math.max(0, Number(c.hp.current) || 0)
    const currentAfter = Math.max(0, currentBefore - hpDamage)
    const alreadyDown = currentBefore === 0
    const excessAtZero = Math.max(0, hpDamage - currentBefore)
    const massiveDamage = currentAfter === 0 && excessAtZero >= c.hp.max
    let deathSaves = c.deathSaves

    if (massiveDamage) {
      deathSaves = { ...deathSaves, failures: 3 }
      hpNotice = $t('combat.massiveDamage')
    } else if (alreadyDown && hpDamage > 0) {
      const failures = Math.min(3, deathSaves.failures + (hpCritical ? 2 : 1))
      deathSaves = { ...deathSaves, failures }
      hpNotice = format($t('combat.deathSaveDamage'), { count: Math.min(3, hpCritical ? 2 : 1) })
    } else if (absorbed > 0 && hpDamage > 0) {
      hpNotice = format($t('combat.damageSplit'), { temp: absorbed, current: hpDamage })
    } else if (absorbed > 0) {
      hpNotice = format($t('combat.tempDamageAbsorbed'), { amount: absorbed })
    } else {
      hpNotice = format($t('combat.currentDamageTaken'), { amount: hpDamage })
    }

    updateCharacter({
      hp: { ...c.hp, current: currentAfter, temp: tempBefore - absorbed },
      deathSaves,
    })
  }

  const setCurrentHp = (value) => {
    const parsed = Number(value)
    if (!Number.isFinite(parsed)) return
    const next = Math.max(0, Math.min(c.hp.max, Math.floor(parsed)))
    updateCharacter({
      hp: { ...c.hp, current: next },
      ...(c.hp.current === 0 && next > 0 ? { deathSaves: { successes: 0, failures: 0 } } : {}),
    })
  }

  const askHpChange = (direction) => {
    hpChange = direction
    hpAmount = 1
    hpCritical = false
  }

  const confirmHpChange = () => {
    const amount = Math.floor(Number(hpAmount))
    if (!Number.isFinite(amount) || amount < 1) return
    adjustHp(hpChange * amount)
    hpChange = 0
  }

  const cycleDeathSave = (kind) => {
    const current = c.deathSaves[kind]
    updateField(`deathSaves.${kind}`, current >= 3 ? 0 : current + 1)
  }

  const toggleCondition = (id) => {
    const active = c.conditions.includes(id)
    updateCharacter({ conditions: active ? c.conditions.filter(x => x !== id) : [...c.conditions, id] })
  }

  const beginHitDieSpend = (index) => {
    const die = c.hitDice[index]
    const sides = Number(String(die?.die).match(/\d+/)?.[0])
    if (!die || !sides || die.current <= 0 || c.hp.current >= c.hp.max) return
    pendingHitDieIndex = index
    hitDieRollValue = 1
    showHitDieRollModal = true
  }

  const closeHitDieRollModal = () => {
    showHitDieRollModal = false
    pendingHitDieIndex = -1
  }

  const confirmHitDieSpend = () => {
    const hitDice = [...c.hitDice]
    const die = hitDice[pendingHitDieIndex]
    const sides = Number(String(die?.die).match(/\d+/)?.[0])
    const roll = Math.floor(Number(hitDieRollValue))
    if (!die || die.current <= 0 || !sides || roll < 1 || roll > sides || c.hp.current >= c.hp.max) return

    const conModifier = abilityMod(c.abilities.con)
    const healing = Math.max(0, roll + conModifier)
    hitDice[pendingHitDieIndex] = { ...die, current: die.current - 1 }
    const currentHp = Math.min(c.hp.max, c.hp.current + healing)
    const recoveredHp = currentHp - c.hp.current
    const result = format($t('combat.hitDieRecoveryResult'), {
      die: die.die,
      roll,
      con: conModifier >= 0 ? `+${conModifier}` : conModifier,
      amount: recoveredHp,
    })
    updateCharacter({
      hitDice, hp: { ...c.hp, current: currentHp },
      ...(c.hp.current === 0 && currentHp > 0 ? { deathSaves: { successes: 0, failures: 0 } } : {}),
    })
    hpNotice = result
    restMessage = result
    closeHitDieRollModal()
  }

  const finishLongRest = () => {
    const hitDice = c.hitDice.map(die => ({ ...die, current: die.total }))
    const slots = Object.fromEntries(Object.entries(c.spellcasting.slots || {}).map(([level, slot]) => [level, { ...slot, used: 0 }]))
    updateCharacter({
      hp: { ...c.hp, current: c.hp.max }, hitDice,
      spellcasting: { ...c.spellcasting, slots },
      exhaustion: Math.max(0, c.exhaustion - 1),
      deathSaves: { successes: 0, failures: 0 },
      // Every limited-use feature (Second Wind, Action Surge, Indomitable,
      // superiority and psionic dice...) comes back on a long rest.
      resources: rechargeAfterRest(c, 'long'),
    })
    restModal = ''
  }

  // A short rest refunds the features that recharge on it (one use only for
  // those with shortRestRegain, such as Second Wind).
  const finishShortRest = () => {
    // Gli slot di Magia del Patto (Warlock) si recuperano con un riposo breve.
    const pactUsed = c.spellcasting.slots?.pact
    updateCharacter({
      resources: rechargeAfterRest(c, 'short'),
      ...(pactUsed ? { spellcasting: { ...c.spellcasting, slots: { ...c.spellcasting.slots, pact: { used: 0 } } } } : {}),
    })
    restModal = ''
  }
</script>

<section class="condition-dock card" class:is-sticky={activeConditions.length > 0} aria-label={$t('combat.conditions')}>
  <div class="condition-dock-main">
    <div class="condition-dock-heading">
      <span class="section-title">{$t('combat.conditions')}</span>
      <span class="condition-count">{activeConditions.length}</span>
    </div>
    <div class="condition-active-list">
      {#if activeConditions.length}
        {#each activeConditions as cond (cond.id)}
          {@const label = cond.name}
          <button
            type="button"
            class="condition-toggle condition-chip print-value active"
            style={`--condition-color: ${CONDITION_COLORS[cond.id] ?? 'var(--accent)'}`}
            on:click={() => toggleCondition(cond.id)}
            aria-label={format($t('combat.removeCondition'), { condition: label })}
            title={`${label}: ${gameDataText('conditions', cond.id, 'description', $locale)}`}
          >
            {label}<span aria-hidden="true"> ×</span>
          </button>
        {/each}
      {:else}
        <span class="condition-empty">{$t('combat.noActiveConditions')}</span>
      {/if}
    </div>
  </div>
  <button
    type="button"
    class="btn condition-manage no-print"
    aria-expanded={showConditionPicker}
    aria-controls="combat-condition-options"
    on:click={() => showConditionPicker = !showConditionPicker}
  >
    {$t(showConditionPicker ? 'combat.finishManagingConditions' : 'combat.manageConditions')}
  </button>
</section>

{#if showConditionPicker}
  <div id="combat-condition-options" class="card condition-picker no-print" role="group" aria-label={$t('combat.manageConditions')}>
    {#each CONDITIONS as cond}
      {@const active = c.conditions.includes(cond.id)}
      <button
        type="button"
        class="btn condition-toggle"
        class:active
        style={`--condition-color: ${CONDITION_COLORS[cond.id] ?? 'var(--accent)'}`}
        on:click={() => toggleCondition(cond.id)}
        aria-pressed={active}
        title={gameDataText('conditions', cond.id, 'description', $locale)}
      >
        {gameDataText('conditions', cond.id, 'name', $locale)}
      </button>
    {/each}
  </div>
{/if}

<div class="grid-2col">
  <div class="stack">
    <!-- HP -->
    <div class="card pad">
      <div class="section-title">{$t('combat.hp')}</div>
      <div class="mb-m"><HpBar hp={c.hp} /></div>
      <div class="row hp-values gap-m">
        <div class="hp-current-field grow-2">
          <span class="field-label">{$t('combat.current')}</span>
          <div class="row hp-current-control gap-xs">
            <button class="btn hp-adjust" aria-label={$t('combat.damage')} on:click={() => askHpChange(-1)}>−</button>
            <input class="grow center" type="number" min="0" max={c.hp.max} value={c.hp.current} on:change={(e) => setCurrentHp(e.target.value)} />
            <button class="btn hp-adjust" aria-label={$t('combat.heal')} on:click={() => askHpChange(1)}>+</button>
          </div>
        </div>
        <div class="grow">
          <span class="field-label">{$t('combat.max')}</span>
          <input class="fill center" type="number" value={c.hp.max} readonly aria-readonly="true" title={$t('combat.maxLevelOnly')} />
        </div>
        <div class="grow">
          <span class="field-label">{$t('combat.temp')}</span>
          <input class="fill center" type="number" min="0" value={c.hp.temp} on:change={(e) => updateField('hp.temp', Math.max(0, Number(e.target.value) || 0))} />
        </div>
      </div>
      {#if hpNotice}<p class="hp-notice" role="status">{hpNotice}</p>{/if}
      <div class="hp-hit-dice">
        <div class="row between gap-m">
          <span class="field-label flush">{$t('combat.hitDice')}</span>
          {#if c.hitDice.length === 0}<span class="meta">{$t('combat.noHitDiceAvailable')}</span>{/if}
        </div>
        <div class="hit-die-grid">
          {#each hitDiceByType as hd (hd.die)}
            <button
              type="button"
              class="hit-die-tile"
              disabled={hd.current <= 0 || c.hp.current >= c.hp.max}
              aria-label={format($t('combat.spendHitDieNamed'), { die: hd.die })}
              on:click={() => beginHitDieSpend(hd.index)}
            >
              <span class="hit-die-tile-heading">
                <strong class="hit-die-type">{hd.die}</strong>
                <span class="hit-die-count">{hd.current} / {hd.total}</span>
              </span>
              <span class="hit-die-spend">{$t('combat.spendHitDie')}</span>
            </button>
          {/each}
        </div>
      </div>
    </div>

    <!-- Combat stat panel -->
    <div class="card pad">
      <div class="row panel-head">
        <div class="section-title flush">{$t('combat.ac')} / {$t('combat.initiative')} / {$t('combat.speed')}</div>
        <PanelEditToggle editing={editingCombatStats} on:toggle={(event) => editingCombatStats = event.detail} />
      </div>
      <div class="stat-trio">
        <div class="stat-col">
          <span class="field-label">{$t('combat.ac')}</span>
          {#if editingCombatStats && c.acMode !== 'automatic'}
            <input class="fill center" type="number" value={c.ac} on:change={(e) => updateField('ac', Number(e.currentTarget.value))} />
          {:else}
            <div class="stat-readonly">{c.ac}</div>
          {/if}
        </div>
        <div class="stat-col">
          <span class="field-label">{$t('combat.initiative')}</span>
          {#if editingCombatStats}
            <input class="fill center" type="number" value={c.initiativeBonus} on:change={(e) => updateField('initiativeBonus', Number(e.target.value))} />
          {:else}<div class="stat-readonly">{c.initiativeBonus >= 0 ? `+${c.initiativeBonus}` : c.initiativeBonus}</div>{/if}
        </div>
        <div class="stat-col">
          <span class="field-label">{$t('combat.speed')}</span>
          {#if editingCombatStats}
            <input class="fill center" type="number" step="any" value={feetToDistanceNumber(c.speed, $distanceUnit)} on:change={(e) => {
              const speedInFeet = distanceToFeet(e.target.value, $distanceUnit)
              if (speedInFeet !== null) updateField('speed', speedInFeet)
            }} />
          {:else}<div class="stat-readonly">{formatDistance(c.speed, $distanceUnit)}</div>{/if}
        </div>
      </div>
      <!-- Come viene calcolata la CA: nota in lettura, azione di cambio in modifica. -->
      {#if editingCombatStats}
        <button type="button" class="ac-mode-action" on:click={() => updateCharacter({ acMode: c.acMode === 'automatic' ? 'manual' : 'automatic' })}>{$t(c.acMode === 'automatic' ? 'combat.useManualAc' : 'combat.useAutomaticAc')}</button>
      {:else}
        <small class="ac-mode-note">{$t(c.acMode === 'automatic' ? 'combat.acAutomatic' : 'combat.acManual')}</small>
      {/if}
    </div>

    <div class="card pad">
      <div class="section-title">{$t('combat.rests')}</div>
      <div class="row rest-actions">
        <button class="btn" on:click={() => { restMessage = ''; restModal = 'short' }}>{$t('combat.shortRest')}</button>
        <button class="btn btn-accent" on:click={() => restModal = 'long'}>{$t('combat.longRest')}</button>
      </div>
    </div>

    <!-- Death saves -->
    <div class="card pad">
      <div class="section-title">{$t('combat.deathSaves')}</div>
      <div class="row gap-xl">
        <div>
          <span class="field-label text-success">{$t('combat.successes')}</span>
          <div class="row gap-s">
            {#each [0,1,2] as i}
              <button class="dot-toggle success" class:filled={i < c.deathSaves.successes} aria-label={$t('combat.successes')} on:click={() => cycleDeathSave('successes')}></button>
            {/each}
          </div>
        </div>
        <div>
          <span class="field-label text-danger">{$t('combat.failures')}</span>
          <div class="row gap-s">
            {#each [0,1,2] as i}
              <button class="dot-toggle danger" class:filled={i < c.deathSaves.failures} aria-label={$t('combat.failures')} on:click={() => cycleDeathSave('failures')}></button>
            {/each}
          </div>
        </div>
      </div>
    </div>

    <!-- Exhaustion -->
    <div class="card pad">
      <div class="section-title">{$t('combat.exhaustion')} (1-6)</div>
      <div class="row gap-s">
        {#each [1,2,3,4,5,6] as lvl}
          <button
            class="dot-toggle danger numbered" class:filled={c.exhaustion >= lvl}
            aria-label={`${$t('combat.exhaustion')} ${lvl}`}
            on:click={() => updateField('exhaustion', c.exhaustion === lvl ? lvl - 1 : lvl)}
          >{lvl}</button>
        {/each}
      </div>
    </div>

  </div>

  <div class="stack">
    <WeaponTrainingPanel />
    <AttacksPanel />
  </div>
</div>

<style>
  .grid-2col { grid-template-columns: repeat(auto-fit, minmax(min(370px, 100%), 1fr)); }
  .stat-readonly { min-height: 38px; display: flex; align-items: center; justify-content: center; font: 700 18px var(--font-heading); }
  /* Tre colonne con etichette e valori sulle stesse righe, anche se un'etichetta va a capo. */
  .stat-trio { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); grid-template-rows: auto auto; grid-auto-flow: column; gap: 4px 8px; }
  .stat-col { display: contents; }
  .stat-trio :global(.field-label) { align-self: end; text-align: center; }
  .ac-mode-note { display:block; margin-top:8px; color:var(--text-muted); font-size:10px; line-height:1.3; text-align:center; }
  .ac-mode-action { width:100%; min-height:34px; margin-top:10px; padding:4px 6px; border:1px solid var(--border); border-radius:var(--radius-sm); background:var(--surface-2); color:var(--accent); font:600 11px var(--font-body); cursor:pointer; }
  .ac-mode-action:hover { border-color:var(--accent); }
  .hp-hit-dice { display: grid; gap: 8px; margin-top: 10px; padding-top: 9px; border-top: 1px solid var(--border); }
  .hp-hit-dice > .row { flex: 0 0 auto; }
  .hit-die-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 140px), 1fr)); gap: 8px; }
  .hit-die-tile { display: grid; min-width: 0; min-height: 82px; gap: 8px; padding: 9px 10px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface-2); color: var(--text); font: inherit; text-align: left; cursor: pointer; transition: border-color .16s ease, background .16s ease, transform .16s ease, opacity .16s ease; }
  .hit-die-tile:hover:not(:disabled) { transform: translateY(-1px); border-color: var(--accent); background: color-mix(in srgb, var(--accent) 8%, var(--surface)); }
  .hit-die-tile:disabled { opacity: .5; cursor: not-allowed; }
  .hit-die-tile-heading { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
  .hit-die-type { color: var(--text); font: 700 18px/1 var(--font-heading); }
  .hit-die-count { color: var(--text-muted); font: 600 11px/1.2 var(--font-body); }
  .hit-die-spend { display: grid; min-height: 30px; place-items: center; padding: 4px 8px; border: 1px solid color-mix(in srgb, var(--accent) 44%, var(--border)); border-radius: var(--radius-sm); background: var(--surface); color: var(--accent); font: 600 11px/1.2 var(--font-body); }
  .condition-dock { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; padding: 10px 12px; border-color: var(--border-strong); background: var(--surface); box-shadow: var(--shadow); }
  /* Resta visibile durante lo scorrimento solo quando ci sono condizioni attive. */
  .condition-dock.is-sticky { position: sticky; top: 8px; z-index: 25; }
  .condition-dock-main { display: grid; min-width: 0; gap: 5px; }
  .condition-dock-heading { display: flex; align-items: center; gap: 8px; }
  .condition-dock-heading .section-title { margin: 0; }
  .condition-count { display: inline-grid; min-width: 20px; height: 20px; place-items: center; padding: 0 5px; border-radius: var(--radius); background: var(--surface-2); color: var(--text-muted); font: 700 11px/1 var(--font-body); }
  .condition-active-list { display: flex; min-width: 0; flex-wrap: wrap; gap: 5px; }
  .condition-empty { color: var(--text-muted); font-size: 12px; }
  .condition-picker { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; padding: 12px; }
  .condition-toggle { border-color: color-mix(in srgb, var(--condition-color) 58%, var(--border)); transition: background-color .18s ease, border-color .18s ease, box-shadow .18s ease; }
  .condition-toggle.active { background: color-mix(in srgb, var(--condition-color) 25%, var(--surface)); border-color: var(--condition-color); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--condition-color) 50%, transparent); color: var(--text); }
  .condition-toggle.active:hover { border-color: var(--condition-color); color: var(--text); }
  .condition-chip { min-height: 28px; padding: 3px 8px; border-radius: var(--radius-lg); font: 600 11px/1.2 var(--font-body); }
  @media (max-width: 600px) {
    .condition-dock { align-items: flex-start; flex-direction: column; gap: 8px; }
    .condition-dock-main { width: 100%; }
    .condition-manage { min-height: 36px; }
  }
</style>

{#if hpChange !== 0}
  <Modal title={hpChange < 0 ? $t('combat.damage') : $t('combat.heal')} on:close={() => hpChange = 0}>
    <form on:submit|preventDefault={confirmHpChange}>
      <label class="field-label" for="hp-change-amount">{$t('combat.hpAmountPrompt')}</label>
      <input id="hp-change-amount" class="hp-amount-input" type="number" min="1" step="1" bind:value={hpAmount} />
      {#if hpChange < 0}
        <Toggle class="hp-critical-option" bind:checked={hpCritical}>{$t('combat.criticalHit')}</Toggle>
      {/if}
      <div class="row modal-actions">
        <button type="button" class="btn" on:click={() => hpChange = 0}>{$t('common.cancel')}</button>
        <button type="submit" class="btn btn-accent">{$t('common.confirm')}</button>
      </div>
    </form>
  </Modal>
{/if}

{#if showHitDieRollModal && pendingHitDieIndex >= 0}
  {@const pendingHitDie = c.hitDice[pendingHitDieIndex]}
  {@const pendingHitDieSides = Number(String(pendingHitDie?.die).match(/\d+/)?.[0]) || 0}
  <Modal title={format($t('combat.hitDieModalTitle'), { die: pendingHitDie?.die ?? '' })} on:close={closeHitDieRollModal}>
    <p>{$t('combat.hitDieRollPrompt')}</p>
    <label class="field-label" for="hit-die-roll">{$t('combat.hitDieResult')}</label>
    <input class="fill center" id="hit-die-roll" type="number" min="1" max={pendingHitDieSides} step="1" bind:value={hitDieRollValue} />
    <div class="row modal-actions">
      <button type="button" class="btn" on:click={closeHitDieRollModal}>{$t('common.cancel')}</button>
      <button type="button" class="btn btn-accent" disabled={Number(hitDieRollValue) < 1 || Number(hitDieRollValue) > pendingHitDieSides} on:click={confirmHitDieSpend}>{$t('combat.applyHitDie')}</button>
    </div>
  </Modal>
{/if}

{#if restModal === 'short'}
  <Modal title={$t('combat.shortRest')} on:close={() => restModal = ''}>
    <p>{ $t('combat.shortRestHint') }</p>
    {#if c.hitDice.some(die => die.current > 0)}
      <div class="stack rest-dice">
        {#each hitDiceByType as die (die.die)}
          <div class="row hit-die-actions">
            <span>{die.die} · {die.current}/{die.total}</span>
            <button type="button" class="btn" disabled={die.current <= 0 || c.hp.current >= c.hp.max} aria-label={format($t('combat.spendHitDieNamed'), { die: die.die })} on:click={() => { restModal = ''; beginHitDieSpend(die.index) }}>
              {$t('combat.spendHitDie')}
            </button>
          </div>
        {/each}
      </div>
    {:else}
      <p>{$t('combat.noHitDiceAvailable')}</p>
    {/if}
    {#if restMessage}<p role="status" class="rest-result">{restMessage}</p>{/if}
    <div class="row modal-actions">
      <button class="btn btn-accent" on:click={finishShortRest}>{$t('common.done')}</button>
    </div>
  </Modal>
{:else if restModal === 'long'}
  <Modal title={$t('combat.longRest')} on:close={() => restModal = ''}>
    <p>{$t('combat.longRestHint')}</p>
    <div class="row modal-actions">
      <button class="btn" on:click={() => restModal = ''}>{$t('common.cancel')}</button>
      <button class="btn btn-accent" on:click={finishLongRest}>{$t('common.confirm')}</button>
    </div>
  </Modal>
{/if}
