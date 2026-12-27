<script>
  import { t } from '../../i18n/index.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { formatDistance } from '../../lib/distance.js'
  import { activeOf, footprint, occupants } from '../../lib/encounter.js'
  import { has, incapacitated, speedOf } from '../../lib/tableEffects.js'
  import { spellRule } from '../../lib/spellProfiles.js'
  import { componentsFor, materialHand, revivals } from '../../lib/tableRevival.js'
  import { payments, planSpell } from '../../lib/tableMagic.js'
  import { techniques, techniqueTarget } from '../../lib/tableTechniques.js'
  import { fullAction } from '../../lib/tableCounters.js'

  export let state
  export let ready
  export let version
  export let submit
  export let aim = null
  let selected = ''
  let payment
  let damageType = ''
  let clicks = []
  let free = false, self = false
  let previous

  $: actor = activeOf(state)
  $: if (version !== previous) {
    previous = version
    cancel()
  }
  $: spells = actor?.spells ?? []
  $: castable = spells.some(s => s.cost !== 'reaction')
  $: moves = techniques(state)
  $: index = Number(selected.slice(1))
  $: spell = selected.startsWith('s') && spells[index]
  $: move = selected.startsWith('m') && moves[index]
  $: noDice = move?.free && !actor.counters[actor.training.index].remaining
  $: choices = spell ? payments(state, actor, spell) : []
  $: slot = choices.find(c => c.index === payment) ?? choices[0]
  $: rule = spell && slot && spellRule(spell, slot.level)
  $: material = rule?.revive && componentsFor(actor, rule.revive)
  $: spirit = rule?.revive === 'true_resurrection' && clicks.length && occupants(state).get(clicks[0])
  $: target = move && techniqueTarget(state, move, clicks[0])
  $: plan = rule ? planSpell(state, rule, clicks) : target ?
    { targets: [target], cells: footprint(state.grid, target) } : null
  $: aim = selected ? { cells: plan?.cells ?? [] } : null
  $: canChoose = (rule && rule.shape !== 'self') || (move && !move.fixed)
  $: standCost = Math.floor(speedOf(actor) / 2)
  $: trapped = actor?.effects?.some(e => e.escape)
  function cancel() {
    selected = ''
    payment = undefined
    damageType = ''
    clicks = []
    free = self = false
  }
  export function pick(cell) {
    if (!ready || !canChoose) return
    if (spirit?.noBody) {
      clicks = [clicks[0], cell]
    } else if (rule?.centered && clicks.length) {
      const targets = clicks.slice(1)
      if (targets.includes(cell)) clicks = [clicks[0], ...targets.filter(i => i !== cell)]
      else if (targets.length < rule.count) clicks = [...clicks, cell]
    } else if (rule?.shape === 'chosen' && clicks.includes(cell)) clicks = clicks.filter(i => i !== cell)
    else clicks = rule?.count > clicks.length && plan ? [...clicks, cell] : [cell]
  }
  function confirm() {
    if (!plan || !ready || version !== previous) return
    if (spell) submit('cast', { index, payment: slot.index, cells: clicks, damageType })
    else submit('technique', { move: move.key, attack: move.attack, cell: clicks[0], free: free || noDice, self })
    cancel()
  }
</script>

{#if actor && !incapacitated(actor)}
  <div class="panel">
    <div class="options">
      {#if castable || moves.length}
        <select aria-label={$t('powers.choose')} disabled={!ready} value={selected}
          on:change={e => { cancel(); selected = e.currentTarget.value }}>
          <option value="">{$t('powers.choose')}</option>
          {#each ['action', 'bonus', 'followUp', 'mastery', 'special'] as group}
            {#if spells.some(s => s.cost === group) || moves.some(m => m.group === group)}
              <optgroup label={$t('powers.groups.' + group)}>
                {#each spells as entry, i}
                  {#if entry.cost === group}
                    <option value={'s' + i} disabled={!payments(state, actor, entry).length}>
                      {entry.name} · {entry.level || $t('powers.cantrip')}
                    </option>
                  {/if}
                {/each}
                {#each moves as entry, i}
                  {#if entry.group === group}
                    <option value={'m' + i}>{entry.name}{entry.group !== 'mastery' ? ' · d' + actor.training.die : ''}</option>
                  {/if}
                {/each}
              </optgroup>
            {/if}
          {/each}
        </select>
      {/if}
      {#if !selected}
        {#if actor.effects?.some(e => e.key === 'rage' && e.until <= state.round && e.limit > state.round)}
          <button class="btn" disabled={!ready || state.bonusUsed}
            on:click={() => submit('extendRage', {})}>{$t('wards.extend')} · {$t('turn.bonus')}</button>
        {/if}
        {#if state.disengaged}
          <strong>{$t('responses.safe')}</strong>
        {:else}
          <button class="btn" disabled={!ready || !fullAction(state, actor)}
            on:click={() => submit('disengage', {})}>{$t('responses.disengage')} · {$t('turn.action')}</button>
          {#if actor.reactions?.quick}
            <button class="btn" disabled={!ready || state.bonusUsed}
              on:click={() => submit('disengage', { bonus: true })}>{$t('responses.disengage')} · {$t('turn.bonus')}</button>
          {/if}
        {/if}
      {/if}
      {#if spell && slot && slot.index !== -1}
        <select aria-label={$t('powers.payment')} value={slot.index} on:change={e => { payment = Number(e.currentTarget.value); clicks = [] }}>
          {#each choices as c}
            <option value={c.index}>{actor.counters[c.index].name} · ×{actor.counters[c.index].remaining}</option>
          {/each}
        </select>
      {/if}
      {#if rule?.types}
        <select aria-label={$t('wards.type')} bind:value={damageType}>
          <option value="">{$t('wards.type')}</option>
          {#each rule.types as type}
            <option value={type}>{$t('wards.types.' + type)}</option>
          {/each}
        </select>
      {/if}
      {#if has(actor, 'prone')}
        <button class="btn" disabled={!ready || !standCost || state.spent + standCost > speedOf(actor)}
          on:click={() => submit('stand', {})}>{$t('powers.stand')} · {formatDistance(standCost, $distanceUnit)}</button>
      {/if}
      {#if actor.focus && !selected}
        <button class="btn" disabled={!ready} on:click={() => submit('releaseFocus', {})}>{$t('powers.release')} · {actor.focus.name}</button>
      {/if}
      {#each actor.effects ?? [] as effect, i}
        {#if effect.escape && !selected}
          <button class="btn" disabled={!ready || !fullAction(state, actor)}
            on:click={() => submit('escape', { index: i })}>
            {$t('powers.escape')} · {$t('powers.athletics')} · {$t('powers.dc')} {effect.dc}
          </button>
        {/if}
      {/each}
    </div>
    {#if selected}
      <div class="preview">
        {#if move?.free}
          <label><input type="checkbox" checked={free || noDice} disabled={noDice}
            on:change={e => free = e.currentTarget.checked}/> {$t('turn.relentless')}</label>
        {/if}
        {#if move?.key === 'swap'}
          <label><input type="checkbox" bind:checked={self}/> {$t('powers.selfDefense')}</label>
        {/if}
        {#if rule}
          <strong>{$t('powers.shapes.' + rule.shape)} · {formatDistance(spirit?.noBody ? 10 : rule.radius || rule.range, $distanceUnit)}</strong>
          {#if rule.dice}<span>{rule.dice}</span>{/if}
          {#if rule.revive}
            <span>{$t(rule.revive === 'revivify' ? 'returning.minute' : 'returning.hour')}</span>
            <span>{$t(revivals[rule.revive].oil ? 'returning.oil' : 'returning.diamond')} · {revivals[rule.revive].cost} {$t('inventory.coin.gp')}</span>
            {#if !material}<strong>{$t('returning.missing')}</strong>
            {:else}<b>{material.map(o => o.name + ' × ' + o.amount).join(', ')}</b>{/if}
            {#if !materialHand(actor, material)}<strong>{$t('returning.free')}</strong>{/if}
          {/if}
          {#if rule.damageType && !rule.heal}<span>{$t('wards.types.' + rule.damageType)}</span>{/if}
          {#if rule.save}<span>{$t('powers.save')} {$t('powers.stats.' + rule.save)} · {$t('powers.dc')} {spell.dc}</span>{/if}
          {#if rule.count}<span>{Math.max(0, clicks.length - Number(!!rule.centered))}/{rule.count}</span>{/if}
          {#if rule.shape === 'rays' && clicks.length < rule.count}<span>{$t('powers.raysHint')}</span>{/if}
          {#if spell.focus}<span>{$t('powers.focus')}{actor.focus ? ' · ' + $t('powers.replace') + ' ' + actor.focus.name : ''}</span>{/if}
          {#if rule.manual}<span>{$t('powers.manual')}</span>{/if}
        {/if}
        {#if spirit?.noBody}<span>{spirit.name} · {$t('returning.newBody')}</span>{/if}
        {#if rule?.centered && clicks.length < 2}<span>{$t('rescue.center')}</span>
        {:else if canChoose && !clicks.length}<span>{$t('powers.pick')}</span>
        {:else if !plan}
          {#if !spirit?.noBody || clicks.length > 1}<span role="alert">{$t('powers.invalid')}</span>{/if}
        {:else}<b>{plan.targets.map(p => p.name).join(' · ') || $t('powers.empty')}</b>{/if}
        {#if clicks.length > 1 || spirit?.noBody || (rule?.centered && clicks.length)}<button class="btn" on:click={() => clicks = clicks.slice(0, -1)}>{$t('powers.back')}</button>{/if}
        <button class="btn" on:click={cancel}>{$t('common.cancel')}</button>
        <button class="btn btn-accent" disabled={!ready || !plan || (rule?.types && !damageType) ||
            (rule?.revive && (!material || !materialHand(actor, material)))} on:click={confirm}>
          {spell ? $t('powers.cast') : $t('powers.apply')}
        </button>
      </div>
    {/if}
  </div>
{/if}

<style>
  .panel { padding: 8px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); }
  .options, .preview { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
  .preview { margin-top: 8px; font-size: 13px; overflow-wrap: anywhere; }
  .preview b { flex: 1 1 120px; color: var(--accent); }
  select { min-width: 0; max-width: 100%; flex: 1 1 185px; font-size: 15px; }
  .btn { font-size: 13px; padding: 7px 10px; letter-spacing: normal; }
  button:disabled { opacity: .5; }
  [role=alert] { color: var(--danger); }
</style>
