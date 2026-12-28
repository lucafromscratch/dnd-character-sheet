<script>
  import { t, format } from '../../i18n/index.js'
  import { character, updateCharacter } from '../../stores/character.js'
  import { getSpent } from '../../lib/resources.js'

  export let pool
  export let title
  export let usable = false
  $: c = $character
  $: remaining = Math.max(0, pool.total - getSpent(c, pool.id))

  const spendPoint = (index) => {
    const spent = Math.min(pool.total, getSpent(c, pool.id))
    const remaining = pool.total - spent
    // Tapping a filled pip spends one use, tapping a spent pip gives one back.
    const used = index < remaining ? Math.min(pool.total, spent + 1) : Math.max(0, spent - 1)
    updateCharacter({ resources: { ...c.resources, [pool.id]: { ...(c.resources?.[pool.id] || {}), used } } }, c)
  }

</script>

<div class="resource-row">
  <div class="resource-pool-label">
    {pool.spell ? $t('turn.freeCasts') : pool.kind === 'dice' ? $t('features.dicePool') : $t('features.usesPool')} · {remaining}/{pool.total} {pool.die ?? ''}
  </div>
  {#if usable}
    <button class="btn btn-compact" type="button" disabled={!remaining}
      on:click={() => remaining && spendPoint(0)}>{$t('custom.useFeat')}</button>
  {/if}
  <div class="resource-pips" role="group" aria-label={title}>
    {#each Array(pool.total) as _, i}
      <button type="button" class="resource-pip" class:available={i < remaining} class:spent={i >= remaining}
        aria-pressed={i >= remaining} aria-label={format($t('features.pipLabel'), { index: i + 1, total: pool.total })}
        on:click={() => spendPoint(i)}>{pool.kind === 'dice' ? pool.die?.replace('d', '') : i + 1}</button>
    {/each}
  </div>
  <span class="resource-recharge">
    {#if pool.shortRestRegain && pool.shortRestRegain < pool.total}
      {format($t('sheet.regainSome'), { count: pool.shortRestRegain })}
    {:else}
      {$t('features.rechargeOn')} {$t('features.recharge_' + pool.recharge)}
    {/if}
  </span>
</div>

<style>
  .resource-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
    padding: 10px; background: var(--surface-2); border-radius: var(--radius);
  }
  .resource-pool-label {
    font-family: var(--font-heading);
    font-size: 12px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-muted);
  }
  .resource-pips { display: flex; gap: 6px; flex-wrap: wrap; }
  .resource-pip {
    min-width: max(36px, var(--pip));
    min-height: max(36px, var(--pip));
    padding: 0;
    border-radius: 50%;
    border: 2px solid var(--border-strong);
    background: transparent;
    color: var(--text-muted);
    font: 700 12px var(--font-body);
    cursor: pointer;
  }
  .resource-pip.available { border-color: var(--accent); background: var(--accent); color: var(--accent-text); }
  .resource-pip.spent { border-style: dashed; opacity: 0.65; }
  .resource-recharge { font-size: 13px; color: var(--text-muted); }
  @media (pointer: coarse) {
    .resource-pip { min-width: var(--pip-touch); min-height: var(--pip-touch); font-size: 14px; }
  }
  @media (max-width:600px) {
    .resource-row { align-items:flex-start; gap:8px; }
    .resource-pool-label { flex:1 1 100%; }
  }
</style>
