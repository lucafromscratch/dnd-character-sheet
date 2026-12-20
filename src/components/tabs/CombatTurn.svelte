<script>
  import { t, format } from '../../i18n/index.js'
  import { character, updateCharacter } from '../../stores/character.js'
  import { askConfirm } from '../../stores/dialog.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { formatDistance } from '../../lib/distance.js'
  import { combatOptions, superiority } from '../../lib/combatOptions.js'
  import { canUndoCombat, combatChange } from '../../lib/combat.js'
  import RuleIcon from '../ui/RuleIcon.svelte'
  import SourceBadges from '../ui/SourceBadges.svelte'
  import { customReference } from '../../lib/catalogChoices.js'
  import CombatPrompt from '../popups/CombatPrompt.svelte'

  const sections = [
    { group: 'action', icon: 'sword' }, { group: 'bonus', icon: 'feat' },
    { group: 'reaction', icon: 'shield' }, { group: 'special', icon: 'gem' },
  ]
  const distance = (n, unit) => formatDistance(n, unit)
  const label = (o, tr) => o.name || tr('turn.names.' + o.id)
  let history = []
  let prompt = null
  let spellGroup = ''
  $: c = $character
  $: turn = c.combat
  $: view = turn && combatOptions(c)
  $: move = view?.move
  $: if (history.length && !canUndoCombat(c, history.at(-1))) history = []
  $: activePrompt = prompt === 'correct' ? { id: prompt } : view?.options.find(o => o.id === prompt && !o.reason)

  function apply(id, input) {
    const change = combatChange(c, id, input)
    prompt = null
    if (!change) return
    history = ['start', 'finish'].includes(id) ? [] : [...history.slice(-39), change]
    updateCharacter(change.patch)
    if (['end', 'next', 'finish'].includes(id) || id.startsWith('spell/')) spellGroup = ''
  }

  function undo() {
    const last = history.at(-1)
    if (!last || !canUndoCombat(c, last)) return
    history = history.slice(0, -1)
    updateCharacter(last.before)
  }

  function select(o) {
    if (o.weapons || o.die || o.sentinel || o.spell || ['ready', 'lay_on_hands'].includes(o.id)) prompt = o.id
    else apply(o.id)
  }

  async function finish() {
    if (await askConfirm($t('turn.confirmFinish'), { confirmLabel: $t('turn.finish') })) apply('finish')
  }

  // Collapse a spent category without hiding additional attacks or Nick.
  function remainingOptions(rows, state, actions) {
    return rows.filter(o => {
      if (o.cost === 'action') return actions > 0
      if (o.cost === 'bonus' || o.cost === 'reaction') return !state[o.cost]
      return true
    })
  }

  function note(o, tr, unit, state) {
    if (o.reason) return tr('turn.reasons.' + o.reason)
    if (o.id === 'attack') return format(tr('turn.attacks'), { n: o.cost === 'attack' ? turn.attacks : state.attacksPerAction })
    if (o.id === 'second_wind') return '1d10 + ' + o.level + ' ' + tr('combat.hpShort')
    if (o.id === 'swap') return distance(5, unit) + ' · 1d' + o.die
    if (o.id === 'release') return turn.ready.response
    if (o.id === 'guardian') return format(tr('turn.guardianShort'), { step: distance(5, unit) })
    if (o.id === 'protection') return format(tr('turn.protectionShort'), { step: distance(5, unit) })
    if (o.id === 'riposte') return tr('turn.onMiss') + ' · 1d' + o.die
    if (o.die) return '1d' + o.die
    if (o.id === 'dash' || o.id === 'quickDash') return '+' + distance(state.move.speed, unit)
    if (o.id === 'nick' || o.id === 'light') return o.weapons.map(w => w.name).join(', ')
    if (o.id === 'action_surge') return tr('turn.extra')
    return ''
  }

  function logLine(row, tr, unit) {
    const key = 'turn.names.' + row.id
    const name = tr(key)
    return [name === key ? '' : name, row.name, row.detail,
      row.feet != null && distance(row.feet, unit),
      row.cost != null && row.cost !== row.feet && format(tr('turn.cost'), { distance: distance(row.cost, unit) }),
    ].filter(Boolean).join(' · ')
  }
</script>

<section class="card tracker no-print" aria-label={$t('turn.title')}>
  {#if !turn}
    <div class="start">
      <div><h2><RuleIcon type="class" /> {$t('turn.title')}</h2><p>{$t('turn.intro')}</p></div>
      <button class="btn btn-accent" on:click={() => apply('start')}>{$t('turn.start')}</button>
    </div>
  {:else}
    <div class="top">
      <h2><RuleIcon type="class" /> {format($t('turn.number'), { n: turn.turn })}</h2>
      <button class="btn undo" disabled={!history.length} on:click={undo}>↶ {$t('combat.undo')}</button>
      <button class="btn btn-accent" on:click={() => apply(turn.waiting ? 'next' : 'end')}>{$t(turn.waiting ? 'turn.next' : 'turn.end')}</button>
    </div>
    <div class="status">
      {#each ['action', 'bonus', 'reaction'] as key}
        {@const left = key === 'action' ? view.actions : Number(!turn[key])}
        {@const open = !view.disabled && (key === 'reaction' || !turn.waiting) && left > 0}
        <div class:open><span aria-hidden="true">{open ? '●' : '○'}</span> {$t('turn.' + key)}
          {#if left > 1} ×{left}{/if}
          <span class="sr-only">{$t(open ? 'turn.available' : 'turn.unavailable')}</span>
        </div>
      {/each}
    </div>
    {#if view.disabled}<p class="notice">{$t('turn.reasons.incapacitated')}</p>
    {:else if turn.waiting}<p class="notice">{$t('turn.offTurn')}</p>{/if}
    {#if turn.ready}
      <div class="notice ready">
        <div><strong>{$t('turn.prepared')}</strong><br />{turn.ready.trigger} → {turn.ready.response}</div>
        <button class="btn" on:click={() => apply('cancelReady')}>{$t('turn.drop')}</button>
      </div>
    {/if}
    {#if turn.stoppedTarget}<p class="notice">{$t('turn.stopped')}</p>{/if}
    {#if turn.protecting}<p class="notice">{format($t('turn.protecting'), { step: distance(5, $distanceUnit) })}</p>{/if}
    {#if turn.defense || turn.allyDefense}
      <p class="notice">{#if turn.defense}{$t('combat.ac')} +{turn.defense} {/if}{#if turn.allyDefense}{$t('turn.allyAC')} +{turn.allyDefense} {/if} · {$t('turn.expires')}</p>
    {/if}
    <div class="movement">
      <div class="meter">
        <button class="edit" disabled={turn.waiting || !move.total} on:click={() => prompt = 'correct'}>
          <span>{$t('turn.remaining')}</span><b>{distance(move.remaining, $distanceUnit)} / {distance(move.total, $distanceUnit)}</b>
          <RuleIcon type="edit" size={14} />
        </button>
        <progress value={move.remaining} max={move.total || 1} aria-label={$t('turn.remaining')}></progress>
        {#if turn.spent}
          <p>{format($t('turn.spentMovement'), { distance: distance(turn.spent, $distanceUnit) })}</p>
        {/if}
      </div>
      {#if !turn.waiting}
        <div class="walk">
          {#each [5, 10] as n}
            <button class="btn" disabled={move.remaining < n * move.rate} on:click={() => apply('move', { feet: n })}>
              +{distance(n, $distanceUnit)}
            </button>
          {/each}
          <button class="btn" class:selected={turn.difficult} aria-pressed={turn.difficult} on:click={() => apply('terrain')}>{$t('turn.difficult')}</button>
          {#if move.prone}
            <button class="btn" disabled={!move.speed || move.remaining < move.stand} on:click={() => apply('stand')}>
              {$t('turn.names.stand')} · {distance(move.stand, $distanceUnit)}
            </button>
          {/if}
        </div>
      {/if}
    </div>
    {#if move.rate > 1 && !turn.waiting}<p>{format($t('turn.rate'), { rate: move.rate })}</p>{/if}
    <div class="recap" aria-live="polite">
      {#if turn.log.length}
        <details>
          <summary>{logLine(turn.log.at(-1), $t, $distanceUnit)}</summary>
          <ol>{#each turn.log as row}<li>{logLine(row, $t, $distanceUnit)}</li>{/each}</ol>
        </details>
      {/if}
    </div>
    <div class="options">
      {#each sections as section}
        {@const group = section.group}
        {@const category = view.options.filter(o => o.group === group && (!turn.waiting || group === 'reaction' || o.offTurn))}
        {@const rows = remainingOptions(category, turn, view.actions)}
        {@const spells = rows.filter(o => o.spell)}
        {#if category.length}
          <section class="category">
            <h3><RuleIcon type={section.icon} size={18} /> {$t('turn.' + group)}
              {#if !rows.length}
                <span class="spent">{$t('turn.reasons.spent')}</span>
              {:else if group === 'special' && view.pools[superiority]}
                {@const pool = view.pools[superiority]}
                <span>{pool.remaining}/{pool.total} {pool.die}</span>
              {/if}
            </h3>
            <div class="choices">
              {#each rows.filter(o => !o.spell) as o (o.id)}
                {@const hint = note(o, $t, $distanceUnit, view)}
                {@const pool = view.pools[o.pool]}
                <button class="btn option" class:primary={o.id === 'attack' || o.id === 'nick' || o.id === 'release'}
                  disabled={!!o.reason} on:click={() => select(o)}>
                  <span>{label(o, $t)}{#if pool && o.pool !== superiority}
                    <b>{pool?.remaining ?? 0}/{pool?.total ?? 0}</b>{/if}</span>
                  {#if o.reference}<SourceBadges reference={o.reference} />{/if}
                  {#if hint}<small>{hint}</small>{/if}
                </button>
              {/each}
              {#if spells.length}
                <button class="btn keep-label" aria-expanded={spellGroup === group} on:click={() => spellGroup = spellGroup === group ? '' : group}>
                  <RuleIcon type="spell" size={16}/> {$t('nav.short.spells')} ({spells.length})
                </button>
              {/if}
            </div>
            {#if spells.length && spellGroup === group}
              <div class="choices spells">
                {#each spells as spell}
                  <button class="btn option" disabled={!!spell.reason} on:click={() => select(spell)}>
                    {spell.name}
                    <SourceBadges reference={spell.spell.customRef ? customReference('spells', spell.spell.customRef) : { type: 'spell', id: spell.spell.catalogId }} />
                    {#if spell.reason}<small>{$t('turn.reasons.' + spell.reason)}</small>{/if}
                  </button>
                {/each}
              </div>
            {/if}
            {#if group === 'bonus' && rows.some(o => o.id === 'light' && !o.reason) && view.options.some(o => o.id === 'nick')}
              <p>{$t('turn.sameAttack')}</p>
            {/if}
          </section>
        {/if}
      {/each}
    </div>
    <footer><button class="btn" on:click={finish}>{$t('turn.finish')}</button></footer>
    {#if activePrompt}
      <CombatPrompt option={activePrompt} title={label(activePrompt, $t)} {view} {apply} close={() => prompt = null} />
    {/if}
  {/if}
</section>

<style>
  .tracker { container-type: inline-size; padding: 14px; margin-bottom: 12px; overflow-wrap: anywhere; }
  .start, .top, .ready, .movement, .walk, footer { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
  .start, .ready, .movement { justify-content: space-between; }
  .start div, .ready div { flex: 1 1 210px; }
  h2, h3 { margin: 0; display: flex; align-items: center; gap: 7px; font: 700 19px/1.3 var(--font-title); }
  h2 :global(svg), h3 :global(svg) { color: var(--ink); flex: none; }
  h2 { margin-right: auto; }
  h3 { font-size: 17px; margin-bottom: 9px; }
  h3 span { margin-left: auto; color: var(--ink); font: 700 14px var(--font-body); }
  h3 .spent { font-size: 13px; font-weight: 500; color: var(--text-muted); }
  p, .notice { margin: 5px 0 0; font-size: 13px; line-height: 1.5; color: var(--text-muted); }
  .notice { margin: 10px 0; border-left: 3px solid var(--accent); background: var(--selected-bg); padding: 7px 10px; color: var(--text); }
  .btn { min-height: 44px; padding: 8px 11px; letter-spacing: normal; }
  button:disabled { opacity: .85; color: var(--text-muted); border-color: var(--border); cursor: default; }
  .status { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 5px; margin: 12px 0; }
  .status div { font-size: 13px; font-weight: 650; text-align: center; background: var(--surface-2); color: var(--text-muted); border-radius: var(--radius-sm); padding: 8px 3px; }
  .status .open { background: color-mix(in srgb, var(--success) 10%, var(--surface)); color: var(--text); }
  .open span { color: var(--success); }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .meter { flex: 1 1 255px; }
  .walk .btn { font-variant-numeric: tabular-nums; }
  .edit { padding: 0; width: 100%; background: transparent; border: 0; display: flex; align-items: center; color: var(--text); gap: 6px; font: 500 14px var(--font-body); cursor: pointer; }
  .edit b { margin-left: auto; font-variant-numeric: tabular-nums; }
  progress { display: block; width: 100%; margin-top: 5px; height: 9px; border: 0; border-radius: 6px; overflow: hidden; background: var(--surface-2); }
  progress::-webkit-progress-bar { background: var(--surface-2); }
  progress::-webkit-progress-value { background: var(--ink); }
  .walk .btn { flex: auto; }
  .selected, .primary:not(:disabled) { background: var(--selected-bg); border-color: var(--ink); color: var(--ink); }
  .recap { font-size: 13px; color: var(--text-muted); }
  .recap details { margin-top: 9px; }
  summary { cursor: pointer; padding: 6px 0; color: var(--ink); font-weight: 600; }
  ol { padding-left: 22px; margin: 4px 0 0; line-height: 1.7; }
  .options, .choices { display: grid; gap: 12px; grid-template-columns: minmax(0, 1fr); }
  .options { margin-top: 14px; }
  .category { border-top: 1px solid var(--border); padding-top: 10px; }
  .choices { grid-template-columns: repeat(auto-fit, minmax(min(126px, 100%), 1fr)); gap: 6px; }
  .option { flex-direction: column; min-width: 0; gap: 3px; padding: 8px 6px; }
  .option span { max-width: 100%; }
  .option b { display: inline-block; font-size: 12px; color: var(--ink); margin-left: 5px; }
  small { font-size: 12px; font-weight: 500; color: var(--text-muted); }
  .spells { margin-top: 8px; }
  footer { margin-top: 12px; justify-content: flex-end; }
  footer button { background: none; color: var(--text-muted); }
  @container (min-width: 685px) {
    .options { grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 14px 22px; }
    .category:nth-child(2) { grid-column: 2; }
    .choices { grid-template-columns: repeat(auto-fit, minmax(min(132px, 100%), 1fr)); }
  }
  @container (max-width: 570px) {
    .walk { width: 100%; gap: 5px; }
    .btn { font-size: 13px; padding-inline: 8px; }
    .top { gap: 5px; }
    h2 { font-size: 17px; }
    .status div, .walk .btn { font-size: 12px; }
    .start .btn { width: 100%; }
  }
  @container (max-width: 330px) {
    .top h2 { width: 100%; }
    .top .btn { flex: auto; }
    .choices { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
</style>
