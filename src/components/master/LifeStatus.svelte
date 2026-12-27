<script>
  import { t, format } from '../../i18n/index.js'
  import { lifeOf, savesOf } from '../../lib/tableLife.js'
  import { getSpecies } from '../../lib/dataAccess.js'
  export let p
  export let round = 0
  export let compact = false
  $: life = lifeOf(p)
  $: saves = savesOf(p)
</script>

{#if life !== 'alive' && life !== 'defeated'}
  <span class="life" class:compact class:stable={life === 'stable'}>
    <b>{$t('rescue.' + life)}</b>
    {#if life === 'dead' && p.deathRound != null && !compact}
      <span>{$t('returning.elapsed')} {round - p.deathRound}</span>
    {/if}
    {#if life === 'dying'}
      <span>{$t('combat.successes')} {saves.successes}/3</span>
      <span>{$t('combat.failures')} {saves.failures}/3</span>
    {:else if !compact && life === 'stable' && p.recoverAt}
      <span>{format($t('rescue.hours'), { hours: Math.max(0, Math.ceil((p.recoverAt - (round || 1)) / 600)) })}</span>
    {:else if !compact && saves.massive}
      <span>{$t('combat.massiveDamage')}</span>
    {/if}
  </span>
{/if}
{#if !compact && p.ordeal}<span>{$t('returning.ordeal')} −{p.ordeal}</span>{/if}
{#if !compact && p.drained}<span>{$t('returning.drained')}</span>{/if}
{#if !compact && p.reincarnation}
  <span>d10 · {p.reincarnation.die} · <b>{getSpecies(p.reincarnation.species)?.name ?? p.reincarnation.species}</b>
    · {$t('returning.species')}</span>
{/if}

<style>
  .life { display: flex; flex-wrap: wrap; align-items: baseline; gap: 3px 10px; font-size: 13px;
    background: var(--surface-2); padding: 8px; border-radius: var(--radius-sm); }
  b { color: var(--danger); }
  .stable b { color: var(--success); }
  .compact { font-size: 12px; background: none; padding: 0; gap: 2px 6px; }
</style>
