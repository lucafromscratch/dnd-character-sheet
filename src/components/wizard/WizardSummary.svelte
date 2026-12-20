<script>
  import { createEventDispatcher } from 'svelte'
  import { t, format } from '../../i18n/index.js'
  import { hpIssue } from '../../lib/creationHp.js'
  import { getSpecies, getClass, getBackground, getSubclass } from '../../lib/dataAccess.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { speciesBenefits } from '../../lib/speciesGrants.js'
  import { formatDistance } from '../../lib/distance.js'

  export let draft
  export let preview
  export let state
  export let issues
  export let mobile = false
  const dispatch = createEventDispatcher()

  $: species = getSpecies(draft.speciesId)
  $: speed = preview?.speed ?? speciesBenefits(species, draft.speciesChoices, draft.level).speed
  $: rows = [
    { id: 'species', value: species?.name },
    { id: 'class', value: draft.classId ? [getClass(draft.classId)?.name, draft.level, getSubclass(draft.subclassId)?.name].filter(Boolean).join(' ') : '' },
    { id: 'background', value: getBackground(draft.backgroundId)?.name },
  ]
</script>

<section class="summary" class:mobile>
  {#if !mobile}
    <h2>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22">
        <circle cx="12" cy="7" r="4"/><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2Z"/>
      </svg>
      {draft.name.trim() || $t('wizard.summary')}
    </h2>
  {/if}
  <dl>
    {#each rows as row}
      <div>
        <dt>{$t(`wizard.steps.${row.id}`)}</dt>
        <dd>
          {#if state.reachable.includes(row.id) && state.steps[state.index] !== row.id}
            <button type="button" class="link" aria-label={format($t('wizard.changeStep'), { step: $t(`wizard.steps.${row.id}`) })} on:click={() => dispatch('navigate', row.id)}>
              {row.value || '—'} <span aria-hidden="true">›</span>
            </button>
          {:else}{row.value || '—'}{/if}
        </dd>
      </div>
    {/each}
  </dl>
  {#if state.steps[state.index] !== 'review'}
    <div class="vitals">
      <div><b>{hpIssue(draft) ? '—' : preview?.hp.max ?? '—'}</b><span>{$t('combat.hp')}</span></div>
      <div><b>{preview?.ac ?? '—'}</b><span>{$t('combat.ac')}</span></div>
      <div><b>{species ? formatDistance(speed, $distanceUnit) : '—'}</b><span>{$t('combat.speed')}</span></div>
    </div>
  {/if}
  {#if issues.length}
    <section class="pending">
      <h3>{$t('wizard.remaining')}</h3>
      {#each issues as issue}
        <button type="button" class="issue" on:click={() => dispatch('locate', issue)}>
          {issue.label}<span aria-hidden="true">›</span>
        </button>
      {/each}
    </section>
  {/if}
  {#if mobile}
    <nav aria-label={$t('wizard.title')}>
      {#each state.steps as step, i}
        <button type="button" disabled={!state.reachable.includes(step)} aria-current={i === state.index ? 'step' : undefined}
          on:click={() => dispatch('navigate', step)}>
          <span>{i < state.index && !state.errors[step].length ? '✓' : i + 1}</span> {$t(`wizard.steps.${step}`)}
        </button>
      {/each}
    </nav>
  {/if}
</section>

<style>
  .summary { display: grid; gap: 16px; padding: 20px; border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--surface); overflow-wrap: anywhere; }
  .summary.mobile { border: 0; padding: 0; }
  h2 { display: flex; align-items: center; gap: 10px; font-size: 18px; margin: 0; line-height: 1.3; }
  svg { flex: none; stroke: var(--accent); stroke-width: 1.7; fill: none; stroke-linejoin: round; }
  dl { display: grid; margin: 0; font-size: 14px; }
  dl div { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 44px; border-bottom: 1px solid var(--border); }
  dt, .vitals span, h3 { color: var(--text-muted); }
  dd { margin: 0; font-weight: 600; text-align: right; }
  .vitals { display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: 6px; text-align: center; }
  .vitals div { padding: 12px 2px; border-radius: var(--radius); background: var(--bg); }
  .vitals b { font-size: 19px; }
  .vitals span { display: block; font-size: 12px; margin-top: 5px; }
  button { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 44px; text-align: left; padding: 6px 0; background: none; border: 0; color: var(--text); font: inherit; cursor: pointer; }
  .link, .issue { justify-content: space-between; }
  .link { text-align: right; }
  .link span, .issue span { font-size: 19px; color: var(--accent); }
  button:hover:enabled, button[aria-current] { color: var(--accent); }
  button:disabled { opacity: .55; cursor: default; }
  h3 { margin: 0; font-size: 12px; letter-spacing: .075em; text-transform: uppercase; }
  .pending, nav { border-top: 1px solid var(--border); padding-top: 16px; }
  @media (max-width: 1150px), (max-height: 800px) {
    .summary:not(.mobile) { gap: 10px; padding: 14px; }
    .vitals div { padding: 8px 2px; }
    .pending { padding-top: 10px; }
  }
  .issue { font-size: 14px; line-height: 1.4; }
  nav span { width: 24px; text-align: center; }
</style>
