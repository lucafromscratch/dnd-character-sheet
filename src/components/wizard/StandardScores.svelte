<script>
  import { tick } from 'svelte'
  import { t, abilityName } from '../../i18n/index.js'
  import { ABILITY_IDS, STANDARD_ARRAY } from '../../lib/characterBuilder.js'
  import { assignScore } from './wizardState.js'

  export let scores
  let ability = ''
  let score = null
  let root
  $: owners = Object.fromEntries(ABILITY_IDS.filter(id => scores[id]).map(id => [scores[id], id]))

  async function assign(id, number) {
    scores = assignScore(scores, id, number)
    ability = ''
    score = null
    await tick()
    root.querySelector(`[data-ability="${id}"]`)?.focus({ preventScroll: true })
  }

  async function pickAbility(id) {
    if (score !== null) return assign(id, score)
    ability = ability === id ? '' : id
    if (ability) {
      await tick()
      const current = root.querySelector('.score.selected') ?? root.querySelector('.score:not(.used)') ?? root.querySelector('.score')
      current.focus()
    }
  }

  function pickScore(number) {
    if (ability) return assign(ability, number)
    score = score === number ? null : number
    if (score !== null) root.querySelector('[data-ability]')?.focus()
  }
</script>

<div class="assignment" bind:this={root}>
  <p>{$t('common.scoreHint')}</p>
  <div class="strip" role="group" aria-label={$t('wizard.methodStandard')}>
    {#each STANDARD_ARRAY as n}
      {@const owner = owners[n]}
      <button type="button" class="pick score" class:used={owner} class:selected={score === n || ability && scores[ability] === n}
        aria-pressed={score === n} aria-label={n + ' · ' + (owner ? abilityName(owner) : $t('common.available'))}
        on:click={() => pickScore(n)}>
        <strong>{n}</strong>
        <small>{owner ? abilityName(owner).slice(0, 3).toUpperCase() : '—'}</small>
      </button>
    {/each}
  </div>
  <div class="abilities">
    {#each ABILITY_IDS as id}
      <button type="button" class="pick ability" data-ability={id} class:selected={ability === id}
        aria-pressed={ability === id} on:click={() => pickAbility(id)}>
        {abilityName(id)} <strong>{scores[id] ?? '–'}</strong>
      </button>
    {/each}
  </div>
  {#if ability || score !== null}
    <div class="actions">
      {#if ability && scores[ability]}
        <button type="button" class="btn" on:click={() => assign(ability, null)}>{$t('common.remove')} {scores[ability]}</button>
      {/if}
      <button type="button" class="btn" on:click={() => { ability = ''; score = null }}>{$t('common.cancel')}</button>
    </div>
  {/if}
</div>

<style>
  .assignment { display: grid; gap: 12px; min-width: 0; container-type: inline-size; }
  p { margin: 0; font: 400 14px/1.45 var(--font-body); color: var(--text-muted); }
  .strip { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 5px; }
  .score { display: grid; gap: 4px; padding: 8px 0; color: var(--accent); }
  .score.used:not(.selected) { background: transparent; color: var(--text-muted); }
  .score small { font-size: 11px; }
  .abilities { display: grid; gap: 6px; }
  .ability { display: flex; align-items: center; justify-content: space-between; min-height: 46px; padding: 8px 14px; font-size: 15px; }
  strong { font-size: 17px; }
  .actions { display: flex; gap: 8px; justify-content: flex-end; flex-wrap: wrap; }
  @container (max-width: 288px) { .strip { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
</style>
