<script>
  import { t } from '../../i18n/index.js'
  import { directions } from '../../lib/combatGround.js'

  export let direction
  export let movement = false
</script>

<label>
  {$t(movement ? 'turn.ground.moveDirection' : 'turn.ground.direction')}
  <select bind:value={direction}>
    {#each directions as key}
      <option value={key}>{$t('turn.ground.' + key)}</option>
    {/each}
  </select>
</label>

<style>
  label { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; font-size: 13px; }
  select { min-width: min(8em, 100%); max-width: 100%; min-height: 40px; flex: 1; font-size: 14px; }
</style>
