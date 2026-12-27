<script>
  import { wholePoints } from '../ui/wholePoints.js'
  import Modal from '../ui/Modal.svelte'
  import { t } from '../../i18n/index.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { formatDistance } from '../../lib/distance.js'
  import { formatMod } from '../../lib/dndCalc.js'
  import { modes } from '../../lib/creatures.js'
  import { defense } from '../../lib/tableEffects.js'
  import { weaponReady } from '../../lib/tableGear.js'
  import { longRangePenalty } from '../../lib/gridAttacks.js'
  import { damageOf } from '../../lib/tableDamage.js'
  import DamageInfo from './DamageInfo.svelte'
  import { activeOf, encounterTarget, rollAttack } from '../../lib/encounter.js'

  export let state
  export let target
  export let apply
  export let close
  export let busy
  const actor = activeOf(state)
  const line = encounterTarget(state, target.id)
  let index = 0
  let mode = 'normal'
  let result
  let amount
  $: attack = actor.attacks[index]
  $: far = line && line.feet > attack.long
  $: mode = line && longRangePenalty(attack, line.feet) ? 'disadvantage' : 'normal'

  function roll() {
    result = rollAttack(state, target.id, index, mode)
    amount = result?.damage?.total ?? 0
  }
  async function confirm() {
    if (await apply('strike', { target: target.id, attack: index, result, damage: amount })) close()
  }
</script>

<Modal title={actor.name + ' → ' + target.name} on:close={close}>
  <div class="attack">
    {#if !line}
      <strong>{$t('turn.map.blockedPath')}</strong>
    {:else}
      <strong>{$t('encounter.ac')} {defense(target)} · {formatDistance(line.feet, $distanceUnit)}</strong>
      <select aria-label={$t('turn.map.attack')} bind:value={index} on:change={() => result = null}>
        {#each actor.attacks as a, i}
          <option value={i}>{a.name} {formatMod(a.hit)} · {a.damage}</option>
        {/each}
      </select>
      <small>{$t('attacks.range')} {formatDistance(attack.range, $distanceUnit)}
        {attack.long > attack.range ? ' / ' + formatDistance(attack.long, $distanceUnit) : ''}</small>
      {#if !weaponReady(actor, attack)}
        <strong>{$t('live.unavailable')}</strong>
      {:else if attack.remaining === 0}
        <strong>{$t('live.empty')}</strong>
      {:else if far}
        <strong>{$t('turn.map.outOfRange')}</strong>
      {:else}
        <select aria-label={$t('encounter.rollMode')} bind:value={mode} on:change={() => result = null}>
          {#each modes as key}<option value={key}>{$t('dice.' + key)}</option>{/each}
        </select>
        <button class="btn btn-accent" disabled={busy} on:click={roll}>{$t('encounter.attackRoll')}</button>
        {#if result}
          <strong role="status">{result.roll.calculation} = {result.roll.total} ·
            {result.critical ? $t('encounter.critical') : result.hit ? $t('turn.hit') : $t('turn.miss')}</strong>
          {#if result.hit}
            <small>{$t('dice.damage')} · {result.damage.calculation} = {result.damage.total}</small>
            <label>{$t('encounter.applyAmount')}<input use:wholePoints type="number" min="0" max="99999" bind:value={amount} /></label>
            {#if attack.damageType && Number.isInteger(amount)}
              <DamageInfo details={damageOf(target, amount, attack.damageType).details}/>
            {/if}
            <button class="btn btn-danger" disabled={busy || !Number.isInteger(amount) || amount < 0 || amount > 99999}
              on:click={confirm}>{$t('encounter.damage')}</button>
          {:else}
            <button class="btn btn-accent" disabled={busy} on:click={confirm}>{$t('live.recordMiss')}</button>
          {/if}
        {/if}
      {/if}
      {#if actor.notes}<small>{actor.notes}</small>{/if}
      <small>{$t('encounter.rollHint')}</small>
    {/if}
    <button class="btn" on:click={close}>{$t('common.close')}</button>
  </div>
</Modal>

<style>
  .attack, label { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
  small { color: var(--text-muted); line-height: 1.5; white-space: pre-line; }
  select { min-width: 0; font-size: 15px; }
</style>
