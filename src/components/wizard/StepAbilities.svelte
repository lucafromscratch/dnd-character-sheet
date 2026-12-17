<script>
  import { t, format, abilityName, className } from '../../i18n/index.js'
  import { abilityMod } from '../../lib/dndCalc.js'
  import {
    ABILITY_IDS, STANDARD_ARRAY, POINT_BUY, baseScores, backgroundBonuses, asiBonuses, finalScores, pointBuyCost,
    suggestedScores, getProgression,
  } from '../../lib/characterBuilder.js'
  import Choice from './Choice.svelte'
  import Section from './Section.svelte'

  export let draft

  $: base = baseScores(draft)
  $: bonus = backgroundBonuses(draft)
  $: levelBonus = asiBonuses(draft, getProgression(draft)?.asiLevels ?? [])
  $: total = finalScores(draft)
  $: spent = pointBuyCost(draft.pointBuy)
  $: used = ABILITY_IDS.map((id) => draft.standard[id]).filter(Boolean)
  const sign = (n) => (n >= 0 ? `+${n}` : `${n}`)

  const setStandard = (id, value) => { draft = { ...draft, standard: { ...draft.standard, [id]: value || undefined } } }
  const setManual = (id, value) => { draft = { ...draft, manual: { ...draft.manual, [id]: Math.min(18, Math.max(3, value || 3)) } } }
  const stepPoint = (id, delta) => {
    const next = draft.pointBuy[id] + delta
    if (next < POINT_BUY.min || next > POINT_BUY.max) return
    const scores = { ...draft.pointBuy, [id]: next }
    if (pointBuyCost(scores) > POINT_BUY.budget) return
    draft = { ...draft, pointBuy: scores }
  }
</script>

<div class="step">
  <Choice compact label={$t('wizard.method')} value={draft.abilityMethod}
    options={[{ value: 'standard', label: $t('wizard.methodStandard') }, { value: 'pointbuy', label: $t('wizard.methodPointBuy') }, { value: 'manual', label: $t('wizard.methodManual') }]}
    on:change={(e) => draft = { ...draft, abilityMethod: e.detail }} />

  <div class="scores-grid">
    {#if draft.abilityMethod === 'standard'}
      <Section issue="standard" title={$t('wizard.methodStandard')}>
        <button type="button" class="btn suggest" disabled={!draft.classId} on:click={() => draft = { ...draft, standard: suggestedScores(draft.classId) }}>
          {format($t('wizard.suggested'), { name: draft.classId ? className(draft.classId) : '' })}
        </button>
        <div class="rows">
          {#each ABILITY_IDS as id}
            <label class="row">
              <span>{abilityName(id)}</span>
              <select value={draft.standard[id] ?? ''} on:change={(e) => setStandard(id, Number(e.currentTarget.value))}>
                <option value="">–</option>
                {#each STANDARD_ARRAY as n}
                  <option value={n} disabled={used.includes(n) && draft.standard[id] !== n}>{n}</option>
                {/each}
              </select>
            </label>
          {/each}
        </div>
      </Section>
    {:else if draft.abilityMethod === 'pointbuy'}
      <Section issue="pointbuy" title={$t('wizard.methodPointBuy')} count={`${POINT_BUY.budget - spent}/${POINT_BUY.budget}`} done={spent <= POINT_BUY.budget}>
        <div class="rows">
          {#each ABILITY_IDS as id}
            <div class="row">
              <span>{abilityName(id)}</span>
              <div class="pm">
                <button type="button" class="btn" aria-label={`${abilityName(id)} −`} disabled={draft.pointBuy[id] <= POINT_BUY.min} on:click={() => stepPoint(id, -1)}>−</button>
                <output>{draft.pointBuy[id]}</output>
                <button type="button" class="btn" aria-label={`${abilityName(id)} +`} disabled={draft.pointBuy[id] >= POINT_BUY.max} on:click={() => stepPoint(id, 1)}>+</button>
              </div>
            </div>
          {/each}
        </div>
      </Section>
    {:else}
      <Section issue="manual" title={$t('wizard.methodManual')}>
        <div class="rows">
          {#each ABILITY_IDS as id}
            <label class="row">
              <span>{abilityName(id)}</span>
              <input type="number" inputmode="numeric" min="3" max="18" value={draft.manual[id]} on:change={(e) => setManual(id, e.currentTarget.valueAsNumber)} />
            </label>
          {/each}
        </div>
      </Section>
    {/if}

    <Section title={$t('wizard.finalScores')}>
      <table class="totals">
        <thead><tr><th></th><th>{$t('wizard.base')}</th><th>{$t('wizard.fromOrigin')}</th><th>{$t('wizard.fromLevels')}</th><th>{$t('wizard.total')}</th></tr></thead>
        <tbody>
          {#each ABILITY_IDS as id}
            <tr>
              <th scope="row">{abilityName(id)}</th>
              <td>{base[id]}</td><td>{bonus[id] ? sign(bonus[id]) : '–'}</td><td>{levelBonus[id] ? sign(levelBonus[id]) : '–'}</td>
              <td class="total"><strong>{total[id]}</strong> <span>({sign(abilityMod(total[id]))})</span></td>
            </tr>
          {/each}
        </tbody>
      </table>
    </Section>
  </div>
</div>

<style>
  .step { display: grid; gap: 14px; }
  .scores-grid { display: grid; gap: 14px; align-items: start; }
  @container (min-width: 640px) {
    .scores-grid { grid-template-columns: minmax(295px, 1fr) minmax(0, 1.15fr); }
  }
  .suggest { justify-self: start; }
  .rows { display: grid; gap: 8px; }
  .row { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 48px; }
  .row > span { font-weight: 600; }
  .row select, .row input { width: 110px; min-height: 44px; text-align: center; font-size: 16px; }
  .pm { display: grid; grid-template-columns: 44px 52px 44px; align-items: center; justify-items: center; gap: 4px; }
  .pm .btn { width: 44px; min-width: 44px; min-height: 44px; padding: 0; font-size: 20px; }
  .pm output { font: 700 18px var(--font-body); }
  .totals { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 14px; }
  .totals th, .totals td { padding: 10px 1px; border-bottom: 1px solid var(--border); text-align: center; }
  .totals thead th { color: var(--text-muted); font: 600 12px var(--font-body); }
  .totals th:first-child { width: 30%; }
  .totals th:last-child { width: 22%; }
  .totals thead th { hyphens: auto; }
  @container (max-width: 360px) {
    .totals { font-size: 13px; }
    .totals thead th { font-size: 11px; }
  }
  .totals tbody th { text-align: left; font-weight: 600; }
  .totals .total span { color: var(--text-muted); font-size: 12px; }
</style>
