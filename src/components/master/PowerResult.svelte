<script>
  import { t } from '../../i18n/index.js'
  import DamageInfo from './DamageInfo.svelte'
  export let state
  export let trade = undefined
  $: exchange = trade ?? state.tradeResult
  export let clear = null
  $: report = state.lastPower
  $: death = state.deathResult
  $: checks = state.checks ?? []
  $: effects = state.participants.filter(p => p.effects?.length || p.focus)
  function saveText(save) {
    return [$t('powers.save'), $t('powers.stats.' + save.ability), save.total ?? '—', '·', $t('powers.dc'), save.dc,
      $t(save.success ? 'powers.success' : 'powers.failure')].join(' ')
  }
</script>

{#if death || report || exchange || checks.length || effects.length || state.zones?.length}
  <section class="summary">
    {#if exchange}
      <div role="status" class="line">
        <strong>{$t(exchange.accepted ? 'trade.done' : 'trade.declined')}</strong>
        <span>{state.participants.find(p => p.id === exchange.from)?.name} → {state.participants.find(p => p.id === exchange.to)?.name}</span>
        <span>{exchange.gift.name} × {exchange.gift.amount}</span>
        {#if exchange.back}<span>⇄ {exchange.back.name} × {exchange.back.amount}</span>{/if}
      </div>
    {/if}
    {#if death}
      <div role="status" class="death-result">
        <b>{death.name}</b>
        {#if death.natural}
          · {$t('combat.deathSaves')} · d20 {death.natural}{death.total !== death.natural ? ' → ' + death.total : ''}
          {#if death.mode && death.mode !== 'normal'} · {$t('dice.' + death.mode)}{/if}
        {/if}
        · <strong>{$t('rescue.' + death.outcome)}</strong>
      </div>
    {/if}
    {#if report}
      <div role="status">
        <b>{report.actor} · {report.name || $t(report.medicine ? 'rescue.aid' : report.manualDamage ? 'dice.damage' : 'powers.save')}</b>
        {#if report.countered}<strong> · {$t('responses.countered')}</strong>{/if}
        {#if report.interrupted}<strong> · {$t('returning.interrupted')}</strong>{/if}
        {#if report.manual}<small>{$t('powers.manual')}</small>{/if}
        {#each report.rows as row}
          <div class="line">
            <strong>{row.name}</strong>
            {#if row.die}<span>⚄ {row.die}</span>{/if}
            {#if row.save}<span>{saveText(row.save)}</span>{/if}
            {#if row.skill}
              <span>{$t(report.medicine ? 'rescue.medicine' : 'powers.athletics')} {row.skill.total} · {$t('powers.dc')} {row.skill.dc}
                {$t(row.skill.success ? 'powers.success' : 'powers.failure')}</span>
            {/if}
            {#if row.total != null}<span>{row.total} · {row.critical ? $t('encounter.critical') : row.hit ? $t('turn.hit') : $t('turn.miss')}</span>{/if}
            {#if row.damage != null}<strong class="harm">−{row.damage} {$t('encounter.hp')}</strong>{/if}
            {#if row.reduced}<span>{$t('powers.effects.resistance')} · −{row.reduced}</span>{/if}
            <DamageInfo details={row.details}/>
            {#if row.immune}<span>{$t('wards.conditionImmunities')} · {$t('powers.effects.' + row.immune)}</span>{/if}
            {#if row.blocked}<span>{$t('powers.effects.shield')}</span>{/if}
            {#if row.healed != null}<strong class="heal">+{row.healed} {$t('encounter.hp')}</strong>{/if}
            {#if row.stabilized}<strong class="heal">{$t('combat.stabilized')}</strong>{/if}
            {#if row.revived != null}<strong>{$t(row.revived ? 'returning.revived' : 'returning.declined')}</strong>{/if}
            {#if row.temp != null}<strong>{row.temp} {$t('encounter.temp')}</strong>{/if}
            {#if row.effect}<span>{$t('powers.effects.' + row.effect)}</span>{/if}
          </div>
        {/each}
      </div>
    {/if}
    {#each checks as check}
      <div>{check.name} · {check.spell} · {$t('powers.focus')} · {check.save ? saveText(check.save) : $t('powers.failure')}</div>
    {/each}
    {#if effects.length || state.zones?.length}
      <div class="line">
        {#each state.zones ?? [] as zone, i}
          <span class="tag">{zone.name}
            {#if clear}<button aria-label={$t('powers.remove') + ' · ' + zone.name}
              on:click={() => clear('clearZone', { id: zone.source, index: i })}>×</button>{/if}
          </span>
        {/each}
        {#each effects as p}
          {#if p.focus}
            <span class="tag">{p.name} · {$t('powers.focus')} · {p.focus.name}
              {#if p.focus.casting} · {$t('returning.turns')} {p.focus.casting}{/if}
              {#if clear}<button aria-label={$t('powers.release') + ' · ' + p.name}
                on:click={() => clear('releaseFocus', { id: p.id })}>×</button>{/if}
            </span>
          {/if}
          {#each p.effects ?? [] as e, i}
            <span class="tag">{p.name} · {$t('powers.effects.' + e.key)}
              {#if e.type} · {$t('wards.types.' + e.type)}{/if}
              {#if clear && (p.hp || e.key !== 'prone')}<button aria-label={$t('powers.remove') + ' · ' + p.name + ' · ' + $t('powers.effects.' + e.key)}
                on:click={() => clear('clearEffect', { id: p.id, index: i })}>×</button>{/if}
            </span>
          {/each}
        {/each}
      </div>
    {/if}
  </section>
{/if}

<style>
  .summary { flex: none; max-height: 158px; overflow: auto; font-size: 13px; background: var(--surface);
    padding: 9px 12px; border: 1px solid var(--border); border-radius: var(--radius); overflow-wrap: anywhere; }
  .line { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 10px; margin-top: 5px; }
  .death-result { font-size: 14px; padding-block: 4px; }
  .tag { padding: 4px 8px; border-radius: 6px; background: var(--selected-bg); }
  .harm { color: var(--danger); }
  .heal { color: var(--success); }
  small { display: block; font-size: 13px; color: var(--text-muted); }
  button { background: transparent; padding: 1px 5px; font-size: 18px; border: 0; color: inherit; cursor: pointer; }
</style>
