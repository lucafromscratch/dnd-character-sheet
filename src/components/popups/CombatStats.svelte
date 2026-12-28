<script>
  import { createEventDispatcher } from 'svelte'
  import Modal from '../ui/Modal.svelte'
  import Toggle from '../ui/Toggle.svelte'
  import { t } from '../../i18n/index.js'
  import { character, updateCharacter } from '../../stores/character.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { distanceToFeet, feetToDistanceNumber } from '../../lib/distance.js'
  import { calculateCharacterArmorClass } from '../../lib/armorClass.js'
  import { formatMod, getInitiative } from '../../lib/dndCalc.js'

  const dispatch = createEventDispatcher()
  const original = $character
  const close = () => dispatch('close')
  let automatic = $character.acMode === 'automatic'
  let ac = $character.ac
  let initiativeBonus = $character.initiativeBonus
  let initiativeAddDex = $character.initiativeAddDex
  $: initiative = getInitiative({ ...$character, initiativeAddDex, initiativeBonus })
  let speed = feetToDistanceNumber($character.speed, $distanceUnit)

  function save() {
    const feet = distanceToFeet(speed, $distanceUnit)
    if (!Number.isFinite(feet) || feet < 0 || !Number.isSafeInteger(initiativeBonus) || (!automatic && !Number.isSafeInteger(ac))) return
    const patch = { acMode: automatic ? 'automatic' : 'manual', ac: automatic ? original.ac : ac, initiativeBonus, initiativeAddDex, speed: feet }
    if (updateCharacter(patch, original)) close()
  }
</script>

<Modal stale={original !== $character} title={$t('combat.stats')} on:close={close}>
  <form on:submit|preventDefault={save}>
    <label>{$t('combat.ac')}
      {#if automatic}
        <input type="number" readonly value={calculateCharacterArmorClass($character)} />
      {:else}
        <input type="number" required bind:value={ac} />
      {/if}
    </label>
    <Toggle bind:checked={automatic}>{$t('combat.acAutomatic')}</Toggle>
    <label>{$t(initiativeAddDex ? 'combat.initiativeExtra' : 'combat.initiative')}<input type="number" required bind:value={initiativeBonus} /></label>
    <Toggle bind:checked={initiativeAddDex}>{$t('combat.initiativeDex')} · {formatMod(initiative)}</Toggle>
    <label>{$t('combat.speed')} ({$distanceUnit})<input type="number" min="0" step="any" required bind:value={speed} /></label>
    <div class="modal-actions">
      <button type="button" class="btn" on:click={close}>{$t('common.cancel')}</button>
      <button class="btn btn-accent">{$t('sheet.save')}</button>
    </div>
  </form>
</Modal>

<style>
  label { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 14px 0; font-size: 15px; }
  input { width: 90px; font-size: 16px; text-align: center; }
  input:read-only { color: var(--text-muted); }
</style>
