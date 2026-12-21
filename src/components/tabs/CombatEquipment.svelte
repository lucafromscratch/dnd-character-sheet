<script>
  import { t } from '../../i18n/index.js'
  import { updateArrayItem } from '../../stores/character.js'
  import RuleIcon from '../ui/RuleIcon.svelte'
  import RuleLink from '../ui/RuleLink.svelte'

  export let view
  export let select
  export let ac
  export let active
  let expanded
  $: expanded = !active

  $: items = view.equipment
  $: equipped = items.filter(row => row.equipped)
  $: stored = items.filter(row => !row.equipped && (row.attack || row.armor) && (row.item.qty ?? 1) > 0)
  $: other = items.filter(row => !row.equipped && !row.attack && !row.armor && (row.item.qty ?? 1) > 0)
</script>

<section class="gear card no-print" aria-label={$t('inventory.equipment')}>
  <button class="heading" aria-expanded={expanded} on:click={() => expanded = !expanded}>
    <span class="section-title"><RuleIcon type="gear" /> {$t('inventory.equipment')}</span>
    <strong title={$t('combat.ac')}>{$t('turn.acShort')} {ac}</strong>
    <span aria-hidden="true">{expanded ? '▾' : '▸'}</span>
  </button>
  {#each [equipped, stored] as rows, i}
    <div class="group">
      <h3>{$t(i ? 'turn.canEquip' : 'inventory.equipped')}</h3>
      {#if !expanded}
        <button class="summary" on:click={() => expanded = true}>
          {rows.map(row => row.item.name || $t('common.unnamed')).join(' · ') || '—'}
          {#if i && other.length} · {$t('turn.otherGear')} ({other.length}){/if}
        </button>
      {:else}
        <div class="items">
          {#each rows as row (row.field + row.item.id)}
            {@const name = row.item.name || $t('common.unnamed')}
            {@const change = view.options.find(o => o.handItem === row && o.operation === (row.sides.length ? 'stow' : 'draw'))}
            {@const action = row.key ? $t(row.shield ? (row.equipped ? 'turn.hands.doff' : 'turn.hands.don')
              : row.sides.length ? 'turn.names.stow' : 'turn.names.draw') : $t(row.equipped ? 'inventory.stowAction' : 'inventory.equipAction')}
            <div class="item" class:active={row.equipped}>
              <div class="info">
                <span><RuleIcon type={row.icon || (row.armor ? 'shield' : 'gear')} size={16} />
                  {name}{row.item.qty > 1 ? ' ×' + row.item.qty : ''}</span>
                {#if row.mastery}
                  <RuleLink reference={{ type: 'rule', id: row.mastery.id }} name={row.mastery.name} />
                {/if}
                {#if row.sides.length}
                  <small>{row.sides.map(side => $t('turn.hands.' + side)).join(' · ')}</small>
                {:else if row.key && row.equipped}<small>{$t('turn.hands.carried')}</small>{/if}
                {#if change?.reason}<small>{$t('turn.reasons.' + change.reason)}</small>
                {:else if change && active}<small>{$t('turn.pickupTiming.' + change.timing)}</small>{/if}
                {#if row.field === 'attacks'}<small>{$t('turn.standalone')}</small>{/if}
              </div>
              <button type="button" aria-label={action + ' · ' + name} disabled={!!row.key && (!change || !!change.reason)}
                on:click={() => row.key ? select(change) : updateArrayItem(row.field, row.item.id, { equipped: !row.equipped })}>
                {action}
              </button>
            </div>
          {:else}
            <small>{$t(i ? 'turn.noStoredGear' : 'inventory.noEquipped')}</small>
          {/each}
          {#if i && other.length}
            <details>
              <summary>{$t('turn.otherGear')} ({other.length})</summary>
              <div class="items">
                {#each other as row (row.item.id)}
                  <button type="button" on:click={() => updateArrayItem('equipment', row.item.id, { equipped: true })}>
                    + {row.item.name || $t('common.unnamed')}{row.item.qty > 1 ? ' ×' + row.item.qty : ''}
                  </button>
                {/each}
              </div>
            </details>
          {/if}
        </div>
      {/if}
    </div>
  {/each}
</section>

<style>
  .gear { padding: 12px 14px; margin-bottom: 12px; container-type: inline-size; }
  .heading, .items, .item, .info span { display: flex; align-items: center; gap: 6px; }
  .heading, .summary { border: 0; padding: 0; width: 100%; text-align: left; }
  .heading { margin: -5px 0 5px; font-size: 15px; }
  .summary { font-size: 13px; line-height: 1.5; min-height: 24px; overflow-wrap: anywhere; }
  .section-title { margin: 0 auto 0 0; }
  strong { font-size: 14px; white-space: nowrap; }
  .group { display: grid; grid-template-columns: 110px minmax(0, 1fr); align-items: center; gap: 6px; }
  .group + .group { padding-top: 8px; margin-top: 8px; border-top: 1px solid var(--border); }
  h3, small { margin: 0; color: var(--text-muted); font: 500 12px/1.35 var(--font-body); }
  h3 { font-weight: 650; }
  .items { flex-wrap: wrap; }
  .item { border: 1px solid var(--border); border-radius: var(--radius); max-width: 100%; padding-left: 9px; gap: 9px; overflow-wrap: anywhere; }
  .active { background: var(--selected-bg); }
  .info { padding: 5px 0; min-width: 0; display: grid; font-size: 13px; font-weight: 600; }
  .info :global(svg) { flex-shrink: 0; color: var(--ink); }
  .info :global(.rule-link) { min-height: 26px; font-size: 12px; padding: 0; }
  button, summary { cursor: pointer; color: var(--ink); background: transparent; padding: 6px 10px; min-height: 42px; font: 600 12px var(--font-body); }
  button:disabled { opacity: .6; cursor: default; }
  button { border: 0; border-left: 1px solid var(--border); align-self: stretch; }
  button:hover { background: var(--surface-2); }
  details[open] { flex-basis: 100%; }
  summary { line-height: 30px; }
  details button { border: 1px solid var(--border); border-radius: var(--radius-sm); overflow-wrap: anywhere; }
  @container (max-width: 610px) {
    .group { grid-template-columns: minmax(0, 1fr); gap: 3px; }
    .heading .section-title { font-size: 16px; }
    .item { flex: auto; justify-content: space-between; }
  }
</style>
