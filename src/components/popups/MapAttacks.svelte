<script>
  import { t, format } from '../../i18n/index.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { formatDistance } from '../../lib/distance.js'
  import { formatMod } from '../../lib/dndCalc.js'
  import { aimedAttacks } from '../../lib/gridAttacks.js'
  import { cellName } from '../../lib/battleGrid.js'
  import RuleIcon from '../ui/RuleIcon.svelte'

  export let grid
  export let line
  export let view
  export let turn
  export let select

  const groups = ['followUp', 'action', 'bonus', 'reaction']
  $: attacks = view.options.filter(o => o.weapons && (!turn.waiting || o.group === 'reaction'))
  $: followUps = view.options.filter(o => !o.weapons && !o.operation && !o.reason && o.group === 'followUp')
  $: surge = view.options.find(o => o.id === 'action_surge' && !o.reason)
  $: target = cellName(grid, line.cell)
  $: previous = turn.strike?.targetCell
  $: options = groups.map(group => ({
    group, rows: attacks.filter(o => o.group === group && (!o.reason || o.id === 'attack'))
      .map(option => ({ option, attacks: aimedAttacks(grid, line, option, previous) })),
  }))

  function rangeText(range, unit, tr) {
    if (!range) return tr('turn.map.manualRange')
    return [formatDistance(range.normal, unit), range.max !== range.normal && formatDistance(range.max, unit)]
      .filter(Boolean).join(' / ')
  }
</script>

<div class="aim-summary" aria-live="polite">
  <strong>{$t('turn.map.target')} {target} · {formatDistance(line.feet, $distanceUnit)}</strong>
  {#if line.blocked}<span>{$t(Object.values(grid.tiles).includes('door') ? 'turn.map.blockedPath' : 'turn.map.blockedShot')}</span>
  {:else if view.disabled}<span>{$t('turn.reasons.incapacitated')}</span>
  {:else if turn.waiting}<span>{$t('turn.reaction')}</span>
  {:else}<span>{format($t('turn.attacks'), { n: turn.attacks || (view.actions ? view.attackCount : 0) })}</span>{/if}
</div>
{#if !line.blocked && !view.disabled}
  {#key line.cell}
    <div class="choices">
      {#if followUps.length}
        <div class="follow">
          <strong>{$t('turn.followUp')}{#if previous != null} · {cellName(grid, previous)}{/if}</strong>
          {#each followUps as o}
            <button class="btn" on:click={() => select(o)}>{o.name || $t('turn.names.' + o.id)}</button>
          {/each}
        </div>
      {/if}
      {#if surge && !turn.attacks && !view.actions}
        <button class="btn" on:click={() => select(surge)}>{$t('turn.names.action_surge')}</button>
      {/if}
      {#each options as section}
        {#if section.rows.length}
          <section aria-label={$t('turn.' + section.group)}>
            <h3>{$t('turn.' + section.group)}</h3>
            {#each section.rows as { option, attacks }}
              {#if option.reason}
                <small>{$t('turn.reasons.' + option.reason)}</small>
              {:else}
                {#if option.id !== 'attack'}<strong>{option.name || $t('turn.names.' + option.id)}</strong>{/if}
                <div class="strikes">
                  {#each attacks as attack}
                    {@const weapon = attack.weapon}
                    {@const name = weapon?.name || $t('turn.unarmed')}
                    {@const mode = $t(attack.mode === 'ranged' ? 'turn.map.ranged' : 'turn.' + attack.mode)}
                    <button class="btn option keep-label" disabled={!!attack.reason} aria-haspopup="dialog"
                      on:click={() => select(option, weapon?.id ?? 'unarmed', undefined, {
                        name: target, mode: attack.mode, feet: line.feet, long: attack.long,
                      })}>
                      <RuleIcon type={weapon?.icon || 'str'} size={18} />
                      <span>
                        <b>{name} · {mode}</b>
                        <small>{rangeText(attack.range, $distanceUnit, $t)}
                          {#if attack.reason} · {$t('turn.map.' + attack.reason)}
                          {:else if attack.long} · {$t('dice.longRange')}{/if}
                          {#if weapon?.supply} · {weapon.supply.name} ×{weapon.supply.remaining}{/if}
                        </small>
                      </span>
                      {#if weapon}<b>{formatMod(weapon.hit)}</b>{/if}
                    </button>
                  {/each}
                </div>
                {#each option.empty ?? [] as weapon}
                  <small>{weapon.name} · {weapon.blocked ? $t('turn.reasons.' + weapon.blocked)
                    : format($t('turn.noAmmo'), { name: weapon.supply?.name })}</small>
                {/each}
                {#each option.reloading ?? [] as name}
                    <small>{format($t('turn.reloading'), { names: name })}</small>
                {/each}
              {/if}
            {/each}
          </section>
        {/if}
      {/each}
      {#if turn.waiting && turn.reaction}<small>{$t('turn.reasons.noReaction')}</small>{/if}
    </div>
  {/key}
{/if}

<style>
  .aim-summary, .follow { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 10px; font-size: 13px; }
  .aim-summary { justify-content: space-between; }
  .choices { max-height: min(29dvh, 260px); overflow: auto; overscroll-behavior: contain;
    flex-shrink: 0; border-block: 1px solid var(--border); padding: 6px 2px; font-size: 13px; }
  section + section, .follow { margin-top: 6px; }
  h3 { margin: 0 0 4px; font-size: 14px; color: var(--text); }
  .strikes { display: grid; gap: 4px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 256px), 1fr)); margin-block: 4px; }
  .option { width: 100%; padding: 5px 8px; text-align: left; min-height: 46px; }
  .option span { min-width: 0; flex: 1; }
  .option:disabled { cursor: default; color: var(--text-muted); background: transparent; }
  .option:disabled:hover { border-color: var(--border); }
  small { display: block; font-size: 12px; color: var(--text-muted); font-weight: 500; }
  .follow strong { width: 100%; }
</style>
