<script>
  import { wholePoints } from '../ui/wholePoints.js'
  import { t, format } from '../../i18n/index.js'
  import { hitDie, hpIssue, hpMethod, rollHitDice } from '../../lib/creationHp.js'
  import Choice from '../ui/Choice.svelte'
  import Section from './Section.svelte'

  export let draft
  export let preview = null
  $: die = hitDie(draft)
  $: count = draft.level - 1
  $: method = hpMethod(draft)
  $: issue = hpIssue(draft)
  $: options = [
    { value: 'average', label: count ? format($t('levelUp.hpAverage'), { value: Math.floor(die / 2) + 1 })
      : format($t('wizard.hpFirst'), { die }) },
    ...(count ? [{ value: 'roll', label: $t('wizard.hpDice') }] : []),
    { value: 'manual', label: $t('wizard.hpManual') },
  ]

  function choose(value) {
    // Switching methods is reversible, even after going back from Review.
    if (value === 'roll' && !draft.hpRolls) draft.hpRolls = Array(count).fill(null)
    draft.hpMethod = value
  }
</script>

<Section issue={issue || 'hp'} title={$t('combat.hp')} done={!issue}
  count={preview && !issue ? preview.hp.max + ' ' + $t('combat.hpShort') : ''}>
  <Choice compact --compact-width="92px" label={$t('combat.hp')} value={method} {options} on:change={e => choose(e.detail)} />
  {#if method === 'manual'}
    <label class="total">
      <span>{$t('wizard.hpFinal')}</span>
      <input use:wholePoints type="number" inputmode="numeric" min="1" step="1" bind:value={draft.hpTotal} />
    </label>
    <p>{$t('wizard.hpIncludes')}</p>
  {:else if method === 'roll'}
    <p>{format($t('turn.diceHint'), { die })}</p>
    <button class="btn btn-accent throw keep-label" type="button" on:click={() => draft.hpRolls = rollHitDice(draft)}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
        <path d="m12 2 9 5v10l-9 5-9-5V7L12 2Zm0 0L6 15h12L12 2Zm-9 5 3 8-3 2m18-10-3 8 3 2M6 15l6 7 6-7"/>
      </svg>
      {format($t('wizard.hpThrow'), { count, die })}
    </button>
    <div class="rolls">
      {#each Array(count) as _, i}
        <label>
          <span>{format($t('reference.level'), { level: i + 2 })}</span>
          <input use:wholePoints={'roll'} type="number" inputmode="numeric" placeholder={'1–' + die} min="1" max={die} step="1" bind:value={draft.hpRolls[i]} />
        </label>
      {/each}
    </div>
    <span class="sr-only" aria-live="polite">{draft.hpRolls.join(', ')}</span>
  {:else if count}
    <p>{format($t('wizard.hpAverageHint'), { die, average: Math.floor(die / 2) + 1 })}</p>
  {/if}
</Section>

<style>
  p { margin: 0; color: var(--text-muted); font: 400 13px/1.45 var(--font-body); }
  .throw { justify-self: start; display: inline-flex; gap: 8px; align-items: center; min-height: 44px; }
  .rolls { display: grid; grid-template-columns: repeat(auto-fit, minmax(84px, 1fr)); gap: 8px; }
  label { min-width: 0; display: grid; gap: 6px; font-size: 13px; font-weight: 600; }
  .total { display: flex; justify-content: space-between; align-items: center; gap: 14px; }
  .total input { width: 7em; }
  input { min-width: 0; width: 100%; min-height: 46px; font-size: 16px; }
  input:invalid { border-color: var(--danger); }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
</style>
