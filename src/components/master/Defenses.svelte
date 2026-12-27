<script>
  import { t } from '../../i18n/index.js'
  import { conditionTypes, damageLists, damageTypes } from '../../lib/tableDamage.js'
  export let p
  export let edit = false
  const keys = [...damageLists, 'conditionImmunities']
  const update = (key, type, enabled) => {
    p[key] = enabled ? [...p[key], type] : p[key].filter(k => k !== type)
  }
</script>

{#if edit}
  <details>
    <summary>{$t('wards.title')}</summary>
    <div class="grid">
      <span>{$t('wards.type')}</span>
      {#each damageLists as key}<b>{$t('wards.' + key)}</b>{/each}
      {#each damageTypes as type}
        <span>{$t('wards.types.' + type)}</span>
        {#each damageLists as key}
          <label><input type="checkbox" aria-label={$t('wards.' + key) + ' · ' + $t('wards.types.' + type)}
            checked={p[key].includes(type)} on:change={e => update(key, type, e.currentTarget.checked)} /></label>
        {/each}
      {/each}
    </div>
    <strong>{$t('wards.conditionImmunities')}</strong>
    <div class="conditions">
      {#each conditionTypes as type}
        <label><input type="checkbox" checked={p.conditionImmunities.includes(type)}
          on:change={e => update('conditionImmunities', type, e.currentTarget.checked)} />{$t('powers.effects.' + type)}</label>
      {/each}
    </div>
  </details>
{:else}
  {#each keys as key}
    {#if p[key]?.length}
      <small><b>{$t('wards.' + key)}</b> · {p[key].map(type => $t((key === 'conditionImmunities' ? 'powers.effects.' : 'wards.types.') + type)).join(', ')}</small>
    {/if}
  {/each}
{/if}

<style>
  details { font-size: 14px; min-width: 0; }
  summary { cursor: pointer; }
  .grid { display: grid; grid-template-columns: 1.2fr 1fr 1fr 1fr; align-items: center; margin-block: 10px; font-size: 13px; }
  .grid b { text-align: center; font-size: 12px; overflow-wrap: anywhere; }
  .grid > * { border-bottom: 1px solid var(--border); min-height: 34px; padding-block: 6px; }
  label { display: flex; justify-content: center; align-items: center; gap: 5px; cursor: pointer; }
  input { width: 18px; height: 18px; }
  .conditions { display: flex; flex-wrap: wrap; margin-top: 8px; gap: 10px; }
  small { display: block; color: var(--text-muted); }
</style>
