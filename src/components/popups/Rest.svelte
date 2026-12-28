<script>
  import { wholePoints } from '../ui/wholePoints.js'
  import { createEventDispatcher } from 'svelte'
  import { character, updateCharacter } from '../../stores/character.js'
  import { t, format } from '../../i18n/index.js'
  import { abilityMod, formatMod } from '../../lib/dndCalc.js'
  import { restPatch, spendHitDie } from '../../lib/health.js'
  import { hitDieSides } from '../../lib/hitDice.js'
  import Modal from '../ui/Modal.svelte'
  import RuleIcon from '../ui/RuleIcon.svelte'
  import CombatRecovery from './CombatRecovery.svelte'
  import { hasRecovery } from '../../lib/combatSupplies.js'

  const dispatch = createEventDispatcher()
  const close = () => dispatch('close')
  let type = ''
  let dieIndex = -1
  let roll
  let result = ''
  let recovering = false
  // La spesa dei dadi è provvisoria finché non viene confermato il riposo.
  const original = $character
  let draft = original
  $: groups = [...new Set(draft.hitDice.map(d => d.die))].map(die => {
    const dice = draft.hitDice.filter(d => d.die === die)
    return {
      die, current: dice.reduce((n, d) => n + d.current, 0), total: dice.reduce((n, d) => n + d.total, 0),
      index: draft.hitDice.findIndex(d => d.die === die && hitDieSides(die) && d.current > 0),
    }
  })
  $: selected = draft.hitDice[dieIndex]

  function spend() {
    const patch = spendHitDie(draft, dieIndex, roll)
    if (!patch) return
    result = format($t('combat.hitDieRecoveryResult'), {
      die: selected.die, roll, con: formatMod(abilityMod(draft.abilities.con)), amount: patch.hp.current - draft.hp.current,
    })
    draft = { ...draft, ...patch }
    dieIndex = -1
    roll = undefined
  }

  function finish() {
    if (hasRecovery(draft.combat)) recovering = true
    else complete()
  }

  function complete(recovery) {
    const patch = restPatch(draft, type, recovery)
    if (!patch || !Object.keys(patch).length) return
    if (updateCharacter({ hp: draft.hp, hitDice: draft.hitDice, ...patch }, original)) close()
  }
</script>

{#if recovering && $character === original}
  <CombatRecovery character={draft} resting confirm={complete} close={() => recovering = false} />
{:else}
<Modal stale={$character !== original} title={$t(type === 'short' ? 'combat.shortRest' : type === 'long' ? 'combat.longRest' : 'combat.rest')} on:close={close}>
  <div class="summary">
    <span><RuleIcon type="heart" /> {draft.hp.current} / {draft.hp.max} {$t('combat.hpShort')}</span>
    {#each groups as group}<span>{group.die} · {group.current}/{group.total}</span>{/each}
  </div>
  {#if !type}
    <div class="choices">
      <button class="btn" on:click={() => type = 'short'}><span><RuleIcon type="hourglass" /></span>{$t('combat.shortRest')}</button>
      <button class="btn" on:click={() => type = 'long'}><span><RuleIcon type="moon" /></span>{$t('combat.longRest')}</button>
    </div>
  {:else}
    <p>{$t(type === 'short' ? 'combat.shortRestHint' : 'combat.longRestHint')}</p>
    {#if type === 'short'}
      {#if selected}
        <form on:submit|preventDefault={spend}>
          <label>{format($t('combat.hitDieModalTitle'), { die: selected.die })}
            <input use:wholePoints={'roll'} type="number" min="1" max={hitDieSides(selected.die)} required bind:value={roll} />
          </label>
          <div class="modal-actions">
            <button type="button" class="btn" on:click={() => { dieIndex = -1; roll = undefined }}>{$t('common.cancel')}</button>
            <button class="btn btn-accent">{$t('combat.applyHitDie')}</button>
          </div>
        </form>
      {:else}
        <div class="choices">
          {#each groups.filter(group => group.index >= 0) as group}
            <button type="button" class="btn" disabled={draft.hp.current >= draft.hp.max} on:click={() => dieIndex = group.index}>
              {format($t('combat.spendHitDieNamed'), { die: group.die })}
            </button>
          {:else}
            <span class="meta">{$t('combat.noHitDiceAvailable')}</span>
          {/each}
        </div>
        {#if result}<p role="status">{result}</p>{/if}
      {/if}
    {/if}
    {#if !selected}
      <div class="modal-actions">
        <button class="btn" on:click={close}>{$t('common.cancel')}</button>
        <button class="btn btn-accent" on:click={finish}>{$t('combat.finishRest')}</button>
      </div>
    {/if}
  {/if}
</Modal>
{/if}

<style>
  .summary, .summary span, .choices, label { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .summary { gap: 14px; padding: 12px; margin-bottom: 16px; border-radius: var(--radius); background: var(--selected-bg); font-size: 14px; }
  .summary span:first-child { font-weight: 650; margin-right: auto; }
  button span { display: inline-flex; }
  .choices button { min-height: 48px; flex: 1 1 150px; }
  p, label { font-size: 15px; line-height: 1.5; }
  label { justify-content: space-between; }
  input { width: 86px; text-align: center; font-size: 16px; }
  button:disabled { opacity: .5; cursor: not-allowed; }
</style>
