<script>
  import SourceBadges from '../ui/SourceBadges.svelte'
  import RuleIcon from '../ui/RuleIcon.svelte'
  import ManualInfoButton from '../ui/ManualInfoButton.svelte'
  import { character, updateField, updateCharacter } from '../../stores/character.js'
  import { characterLabel } from '../../lib/characterCatalog.js'
  import { CONDITIONS } from '../../lib/dataAccess.js'
  import { t, format, gameDataText, locale } from '../../i18n/index.js'
  import { incapacitating } from '../../lib/combatState.js'
  import { askConfirm } from '../../stores/dialog.js'

  export let compact = false
  export let done = null

  $: c = $character
  $: activeConditions = c.conditions.map(id => ({ id, name: characterLabel(c, 'conditions', id) }))
  $: activeCount = activeConditions.length + (c.exhaustion > 0 ? 1 : 0)
  let showConditionPicker = compact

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

  async function toggleCondition(id) {
    const original = c
    const active = c.conditions.includes(id)
    const drop = !active && c.concentration && incapacitating.includes(id)
    if (drop && !await askConfirm(format($t('turn.conditionFocus'), {
      condition: characterLabel(c, 'conditions', id), name: c.concentration.name,
    }), { confirmLabel: $t('turn.stopFocus') })) return
    updateCharacter({
      ...(drop && { concentration: null }),
      conditions: active ? c.conditions.filter(x => x !== id) : [...c.conditions, id],
    }, original)
  }

</script>

<section class="condition-dock card" class:is-sticky={activeCount > 0 && !compact} class:compact aria-label={$t('combat.conditions')}>
  <div class="condition-dock-main">
    <div class="condition-dock-heading">
      <span class="section-title"><RuleIcon type="flag" /> {$t('combat.conditions')}</span>
      <span class="condition-count">{activeCount}</span>
    </div>
    <div class="condition-active-list">
      {#if activeCount}
        {#if c.exhaustion > 0}
          <span class="fatigue"><RuleIcon type="hourglass" size={16} /> {$t('combat.exhaustion')} {c.exhaustion}/6</span>
        {/if}
        {#each activeConditions as cond (cond.id)}
          {@const label = cond.name}
          <div class="condition-pair">
          <button
            type="button"
            class="condition-toggle condition-chip print-value active"
            style={`--condition-color: ${CONDITION_COLORS[cond.id] ?? 'var(--accent)'}`}
            on:click={() => toggleCondition(cond.id)}
            aria-label={format($t('combat.removeCondition'), { condition: label })}
          >
            {label} <SourceBadges reference={{ type: 'condition', id: cond.id }} /><span aria-hidden="true"> ×</span>
          </button>
          <ManualInfoButton name={label} reference={{ type: 'condition', id: cond.id }} />
          </div>
        {/each}
      {:else}
        <span class="condition-empty">{$t('combat.noActiveConditions')}</span>
      {/if}
    </div>
  </div>
  <button
    type="button"
    class="btn condition-manage no-print"
    aria-label={$t(showConditionPicker ? 'combat.finishManagingConditions' : 'combat.manageConditions')}
    aria-expanded={showConditionPicker}
    aria-controls="combat-condition-options"
    on:click={() => { if (compact) done(); else showConditionPicker = !showConditionPicker }}
  >
    {#if showConditionPicker}
      {$t('combat.finishManagingConditions')}
    {:else}
      <span class="long-label">{$t('combat.manageConditions')}</span>
      <span class="short-label">{$t('combat.manageShort')}</span>
    {/if}
  </button>
</section>

{#if showConditionPicker}
  <div id="combat-condition-options" class="card condition-picker no-print" role="group" aria-label={$t('combat.manageConditions')}>
    <div class="exhaustion">
      <strong><RuleIcon type="hourglass" />{$t('combat.exhaustion')} {c.exhaustion}/6</strong>
      <div class="levels">
        {#each [1,2,3,4,5,6] as level}
          <button type="button" class="pick" class:selected={c.exhaustion >= level}
            aria-label={`${$t('combat.exhaustion')} ${level}`} aria-pressed={c.exhaustion >= level}
            on:click={() => updateField('exhaustion', c.exhaustion === level ? level - 1 : level)}>{level}</button>
        {/each}
      </div>
    </div>
    {#each CONDITIONS as cond}
      {@const active = c.conditions.includes(cond.id)}
      <div class="condition-pair">
      <button
        type="button"
        class="btn condition-toggle"
        class:active
        style={`--condition-color: ${CONDITION_COLORS[cond.id] ?? 'var(--accent)'}`}
        on:click={() => toggleCondition(cond.id)}
        aria-pressed={active}
      >
        {gameDataText('conditions', cond.id, 'name', $locale)}
        <SourceBadges reference={{ type: 'condition', id: cond.id }} />
      </button>
      <ManualInfoButton name={cond.name} reference={{ type: 'condition', id: cond.id }} />
      </div>
    {/each}
  </div>
{/if}

<style>
  .exhaustion { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 18px; padding: 2px 0 10px; margin-bottom: 4px; border-bottom: 1px solid var(--border); }
  .exhaustion strong { display: flex; gap: 8px; align-items: center; font-size: 15px; }
  .exhaustion strong :global(svg) { color: var(--ink); }
  .levels { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 4px; width: min(100%, 300px); }
  .levels button { min-height: 42px; font-size: 14px; }
  .fatigue { display: inline-flex; gap: 6px; align-items: center; background: color-mix(in srgb,var(--warning) 13%,var(--surface)); padding: 6px 10px; border-radius: var(--radius); font-size: 14px; }
  .condition-dock { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; padding: 10px 12px; border-color: var(--border-strong); background: var(--surface); box-shadow: var(--shadow); }
  /* Resta visibile durante lo scorrimento solo quando ci sono condizioni attive. */
  .condition-dock.is-sticky { position: sticky; top: calc(44px + env(safe-area-inset-top, 0px)); z-index: 20; max-height: 36dvh; overflow-y: auto; }
  .condition-dock-main { display: flex; flex-wrap: wrap; align-items: center; min-width: 0; gap: 6px 14px; }
  .condition-dock-heading { display: flex; align-items: center; gap: 8px; }
  .condition-dock-heading .section-title { margin: 0; }
  .condition-count { display: inline-grid; min-width: 20px; height: 20px; place-items: center; padding: 0 5px; border-radius: var(--radius); background: var(--surface-2); color: var(--text-muted); font: 700 11px/1 var(--font-body); }
  .condition-active-list { display: flex; min-width: 0; flex-wrap: wrap; gap: 5px; }
  .condition-empty { color: var(--text-muted); font-size: 12px; }
  .condition-pair { display: flex; min-width: 0; gap: 3px; align-items: stretch; }
  .condition-pair button { flex: 1; min-width: 0; overflow-wrap: anywhere; font-size: 14px; }
  .condition-picker { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(204px, 100%), 1fr)); gap: 6px; margin-bottom: 12px; padding: 12px; }
  .condition-toggle { border-color: color-mix(in srgb, var(--condition-color) 58%, var(--border)); transition: background-color .18s ease, border-color .18s ease, box-shadow .18s ease; }
  .condition-toggle.active { background: color-mix(in srgb, var(--condition-color) 25%, var(--surface)); border-color: var(--condition-color); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--condition-color) 50%, transparent); color: var(--text); }
  .condition-toggle.active:hover { border-color: var(--condition-color); color: var(--text); }
  .condition-chip { min-height: 28px; padding: 3px 8px; border-radius: var(--radius-lg); font: 600 11px/1.2 var(--font-body); }
  .condition-manage { flex-shrink: 0; }
  .compact .condition-chip, .compact + .condition-picker .btn { min-height: 44px; }
  .short-label { display: none; }
  @media (max-width: 520px) {
    .condition-dock { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px; padding-block: 7px; }
    .condition-dock-main { display: contents; }
    .condition-manage { grid-area: 1 / 2; padding-inline: 10px; }
    .condition-active-list { grid-column: 1 / -1; }
    .condition-dock:not(.is-sticky):not(.compact) .condition-active-list, .long-label { display: none; }
    .short-label { display: inline; }
  }
</style>
