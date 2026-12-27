<script>
  import { t } from '../../i18n/index.js'
  import { damageTypes } from '../../lib/tableDamage.js'
  export let value = ''
</script>

<select aria-label={$t('wards.type')} bind:value>
  <option value="">{$t('wards.untyped')}</option>
  {#each damageTypes as key}
    <option value={key}>{$t('wards.types.' + key)}</option>
  {/each}
</select>

<style>
  select { min-width: 0; max-width: 100%; font-size: 14px; }
</style>
