<script>
  import { normalizeSearch } from '../ui/selection.js'
  import { t, format } from '../../i18n/index.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { formatDistance } from '../../lib/distance.js'
  import { formatMod } from '../../lib/dndCalc.js'
  import { customReference } from '../../lib/catalogChoices.js'
  import { requiresConcentration } from '../../lib/concentration.js'
  import { superiority } from '../../lib/combatOptions.js'
  import RuleIcon from '../ui/RuleIcon.svelte'
  import SourceBadges from '../ui/SourceBadges.svelte'
  import ManualInfoButton from '../ui/ManualInfoButton.svelte'

  export let turn
  export let view
  export let select
  export let label
  export let panel = ''
  export let session
  let query = ''
  $: search = normalizeSearch(query)

  const sections = [
    { group: 'action', icon: 'sword' }, { group: 'bonus', icon: 'feat' },
    { group: 'reaction', icon: 'shield' }, { group: 'special', icon: 'gem' },
  ]
  const afterAttack = { group: 'followUp', icon: 'target' }
  $: actions = view.options.filter(o => !o.handItem)
  $: hasFollowUp = actions.some(o => o.group === 'followUp' && !o.reason)
  $: ordered = (hasFollowUp ? [afterAttack, ...sections] : [...sections, afterAttack])
    .filter(s => !panel || panel === s.group || (s === afterAttack && (hasFollowUp || panel === 'special')))

  // An action can be spent while attacks in that action are still available.
  function remaining(rows, state, actions) {
    if (!state) return rows
    return rows.filter(o => {
      if (o.cost === 'action') return actions > 0
      if (o.cost === 'bonus' || o.cost === 'reaction') return !state[o.cost]
      return true
    })
  }

  function note(o, tr, unit, state) {
    if (o.reason) return tr('turn.reasons.' + o.reason)
    if (o.spell && panel) {
      const spell = o.spell
      return [spell.level ? spell.level + '°' : tr('spells.cantrip'),
        requiresConcentration(spell) && tr('spells.concentrationLabel')].filter(Boolean).join(' · ')
    }
    if (o.pickup) return format(tr('turn.throwCount'), { n: o.pickup.used }) + ' · ' + tr('turn.pickupTiming.' + o.timing)
    if (o.id === 'interact') return tr('turn.hands.interactHint')
    if (o.item) {
      const cost = tr(o.usesAttack ? 'turn.replaceAttack' : 'turn.' + o.group)
      if (!o.supply) return cost
      return cost + ' · ' + (o.supply.charges ? format(tr('turn.uses'), { n: o.supply.remaining }) : '×' + o.supply.remaining)
    }
    if (o.id === 'second_wind') return '1d10 + ' + o.level + ' ' + tr('combat.hpShort')
    const die = '1d' + (o.relentless && !state.pools[o.pool].remaining ? 8 : o.die)
    if (o.id === 'swap') return formatDistance(5, unit) + ' · ' + die
    if (o.id === 'release') return turn.ready.response
    if (o.id === 'guardian') return format(tr('turn.guardianShort'), { step: formatDistance(5, unit) })
    if (o.id === 'protection') return format(tr('turn.protectionShort'), { step: formatDistance(5, unit) })
    if (o.id === 'riposte') return tr('turn.onMiss') + ' · ' + die
    if (o.id === 'commanders_strike') return tr('turn.replaceAttack') + ' · ' + die
    if (o.die) return die
    if (o.id === 'dash' || o.id === 'quickDash') return '+' + formatDistance(state.move.speed, unit)
    if (o.id === 'nick' || o.id === 'light') return o.weapons.map(w => w.name).join(', ')
    if (o.id === 'action_surge') return tr('turn.extra')
    if (o.dc) return o.weaponName + ' · ' + format(tr('turn.saveDC'), { dc: o.dc })
    if (o.damage != null) return o.weaponName + ' · ' + tr('attacks.damage') + ' ' + o.damage
    if (o.mastery) return o.weaponName
    return ''
  }

  const reference = o => !o.spell ? o.reference : o.spell.customRef
    ? customReference('spells', o.spell.customRef) : { type: 'spell', id: o.spell.catalogId }
</script>

<div class="options" class:compact={!!panel}>
  {#each ordered as section (section.group)}
    {@const group = section.group}
    {@const category = actions.filter(o => o.group === group && (!turn?.waiting || group === 'reaction' || o.offTurn))}
    {@const unspent = remaining(category, turn, view.actions)}
    {@const count = unspent.filter(o => o.spell).length}
    {@const filter = panel === group && count >= 3 && count < unspent.length}
    {@const magic = filter && $session.spells}
    {@const rows = !filter ? unspent : magic
      ? unspent.filter(o => o.spell && normalizeSearch(o.name).includes(search))
      : unspent.filter(o => !o.spell)}
    {@const attack = rows.find(o => o.id === 'attack')}
    {@const followUp = group === 'followUp' && hasFollowUp}
    {#if category.length}
      <section class="category" class:followUp aria-label={$t('turn.' + group)}>
        {#if !filter}
          <h3><RuleIcon type={section.icon} size={18} /> {$t('turn.' + group)}
            {#if !unspent.length}<small>{$t('turn.reasons.spent')}</small>
            {:else if attack}<small>{$t('turn.names.attack')} · {format($t('turn.attacks'), { n: view.attackCount })}</small>{/if}
          </h3>
        {:else}
          <div class="filters" role="group" aria-label={$t('turn.' + group)}>
            <button type="button" aria-pressed={!magic} on:click={() => session.selectPanel(panel)}>
              <RuleIcon type={section.icon} size={16} /> {$t('turn.otherOptions')}
              {#if group === 'action' && view.attackCount > 1} · {format($t('turn.attacks'), { n: view.attackCount })}{/if}
            </button>
            <button type="button" class="magic" aria-pressed={magic} on:click={() => session.selectPanel(panel, true)}>
              <RuleIcon type="spell" size={16} /> {$t('spells.spellList')} · {count}
            </button>
          </div>
          {#if magic}
            <input type="search" aria-label={$t('wizard.searchSpells')} placeholder={$t('wizard.searchSpells')} bind:value={query} />
            {#if !rows.length}<p role="status">{$t('common.noOptions')}</p>{/if}
          {/if}
        {/if}
        {#if followUp && rows.filter(o => o.mastery).length > 1}
          <p class="limit">{$t('turn.chooseMastery')}</p>
        {/if}
        {#if followUp && rows.filter(o => o.pool === superiority && !o.reason).length > 1}
          <p class="limit">{$t('turn.chooseManeuver')}</p>
        {/if}
        {#if attack}
          <div class="weapons">
            {#each attack.weapons as w (w.id)}
              {@const damage = w.damage + (!w.melee && w.throwing ? w.throwing.bonus : 0)}
              <button class="btn strike keep-label" disabled={!!attack.reason} on:click={() => select(attack, w.id)}>
                <RuleIcon type={w.icon} />
                <span>{w.name}
                  {#if w.mastery}<small>{w.mastery}</small>{/if}
                  {#if w.drawThrow}<small>{$t('turn.hands.drawThrow')}</small>
                  {:else if w.twoHands}<small>{$t('turn.hands.both')}</small>
                  {:else if w.versatile}<small>{$t('turn.hands.both')} · {w.versatile}</small>{/if}
                  {#if w.throwing}<small>{w.melee ? $t('turn.melee') + ' / ' : ''}{$t('turn.throw')} · ×{w.qty}</small>{/if}
                  {#if w.supply}<small>{w.supply.name} ×{w.supply.remaining}</small>{/if}
                </span>
                <strong><RuleIcon type="dice" size={16} /> {formatMod(w.hit)} · {w.dice}{damage ? formatMod(damage) : ''}</strong>
              </button>
            {/each}
            {#each attack.empty as w (w.id)}
              <button class="btn strike unavailable keep-label" disabled>
                <RuleIcon type={w.icon} />
                <span>{w.name}<small>{w.blocked ? $t('turn.reasons.' + w.blocked) : format($t('turn.noAmmo'), { name: w.supply.name })}</small></span>
              </button>
            {/each}
            <button class="btn strike keep-label" disabled={!!attack.reason} on:click={() => select(attack, 'unarmed')}>
              <RuleIcon type="dice" /> {$t('turn.unarmed')}
            </button>
            {#if attack.reloading.length}
              <small>{format($t('turn.reloading'), { names: attack.reloading.join(', ') })}</small>
            {/if}
          </div>
        {/if}
        <div class="choices">
          {#each rows.filter(o => o !== attack) as o (o.id)}
            {@const hint = note(o, $t, $distanceUnit, view)}
            {@const pool = view.pools[o.pool]}
            {@const name = label(o, $t)}
            <div class="split-option">
              <button class="btn option keep-label" class:primary={o.mastery || o.id === 'nick' || o.id === 'release'}
                class:unavailable={!!o.reason} disabled={!turn || !!o.reason} on:click={() => select(o)}>
                <span>{#if o.spell}<RuleIcon type="spell" size={14} /> {/if}{name}{#if pool && o.pool !== superiority}
                  <b>{pool.remaining}/{pool.total}</b>{/if}</span>
                {#if reference(o)}<SourceBadges reference={reference(o)} />{/if}
                {#if hint}<small>{hint}</small>{/if}
              </button>
              {#if o.description && (!turn || o.reason)}
                <ManualInfoButton reference={o.reference} {name} />
              {/if}
            </div>
          {/each}
        </div>
        {#if rows.some(o => o.pickup && !o.reason)}
          <p>{$t('turn.pickupHint')}</p>
        {/if}
        {#if group === 'bonus' && rows.some(o => o.id === 'light' && !o.reason) && view.options.some(o => o.id === 'nick')}
          <p>{$t('turn.sameAttack')}</p>
        {/if}
      </section>
    {/if}
  {/each}
</div>

<style>
  .options, .choices, .weapons { display: grid; gap: 12px; grid-template-columns: minmax(0, 1fr); }
  .compact .category { border-top: 0; padding-top: 0; }
  .compact .category:first-child h3 { margin-bottom: 5px; }
  .filters { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); margin-bottom: 8px; gap: 4px; }
  .filters button { display: flex; align-items: center; gap: 6px; justify-content: center; padding: 4px; min-height: 44px;
    background: transparent; color: var(--text-muted); cursor: pointer; font: 650 13px var(--font-body);
    border: 0; border-bottom: 2px solid var(--border); }
  .filters button[aria-pressed=true] { border-color: var(--ink); color: var(--ink); }
  input[type=search] { width: 100%; min-height: 44px; margin-bottom: 8px; font-size: 16px; }
  .compact .followUp { background: var(--selected-bg); padding: 10px; border-radius: var(--radius); }
  .compact .strike { min-height: 46px; }
  .compact .strike strong { flex: 0 1 auto; min-width: 62px; }
  .compact .strike span { min-width: 0; }
  @container (min-width: 685px) {
    .compact.options { grid-template-columns: minmax(0, 1fr); }
    .compact .category:has(.weapons) { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr); column-gap: 18px; align-items: start; }
    .compact .category:has(.weapons) h3, .filters { grid-column: 1 / -1; }
  }
  .options { margin-top: 14px; }
  .category { border-top: 1px solid var(--border); padding-top: 10px; }
  .followUp { grid-column: 1 / -1; }
  .limit { margin: 0 0 7px; }
  h3 { margin: 0 0 9px; display: flex; align-items: center; gap: 7px; font: 700 17px/1.3 var(--font-title); }
  h3 :global(svg), .strike :global(svg) { color: var(--ink); flex: none; }
  h3 small { margin-left: auto; text-align: right; }
  p, small { color: var(--text-muted); font: 500 12px/1.4 var(--font-body); }
  p { margin: 6px 0 0; }
  .weapons { gap: 5px; margin-bottom: 8px; }
  .choices { grid-template-columns: repeat(auto-fit, minmax(min(138px, 100%), 1fr)); gap: 6px; }
  .btn { min-width: 0; min-height: 44px; padding: 8px; letter-spacing: normal; }
  .btn:disabled { cursor: default; opacity: 1; color: var(--text); border-color: var(--border); }
  .btn.unavailable { color: var(--text-muted); background: transparent; }
  .strike, .primary:not(:disabled) { background: var(--selected-bg); color: var(--ink); }
  .strike { justify-content: flex-start; text-align: left; gap: 9px; }
  .strike strong { margin-left: auto; font: 700 15px var(--font-body); font-variant-numeric: tabular-nums; }
  .strike small { display: block; }
  .option { flex-direction: column; gap: 3px; width: 100%; }
  .option:only-child { border-radius: var(--radius-sm); }
  .option span { max-width: 100%; }
  .option b { display: inline-block; font-size: 12px; color: var(--ink); margin-left: 5px; }
  @container (min-width: 685px) {
    .options { grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 14px 22px; }
    .category:has(.weapons) { grid-row: span 3; }
  }
  @container (max-width: 330px) {
    .choices { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .btn { padding-inline: 5px; font-size: 12px; }
  }
</style>
