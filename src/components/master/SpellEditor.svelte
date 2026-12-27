<script>
  import { t } from '../../i18n/index.js'
  import { SPELLS } from '../../lib/dataAccess.js'
  import { defaultCharacter } from '../../lib/characterModel.js'
  import { spellProfile, spellRule } from '../../lib/spellProfiles.js'
  import { revivals } from '../../lib/tableRevival.js'
  import { baseId } from '../../lib/data/sourceIndex.js'
  import { abilities } from '../../lib/tableEffects.js'
  import { shapes, selectableEffects } from '../../lib/tableMagic.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { distanceToFeet, feetToDistanceNumber } from '../../lib/distance.js'
  import DamageSelect from './DamageSelect.svelte'

  export let p
  let selected = ''
  let index = 0
  $: spell = p.spells[index]
  $: custom = spell?.custom
  const catalog = SPELLS.filter(s => Object.hasOwn(revivals, baseId(s.id)) || /^(azione|reazione|action|bonus action|reaction)/i.test(s.castingTime))
    .sort((a, b) => a.name.localeCompare(b.name))

  function add() {
    const source = catalog.find(s => s.id === selected)
    if (!source) return
    const cost = /bonus/i.test(source.castingTime) ? 'bonus' : /^(reaction|reazione)/i.test(source.castingTime) ? 'reaction' : 'action'
    const profile = spellProfile(source, cost, defaultCharacter())
    index = p.spells.length
    p.spells = [...p.spells, { ...profile, atWill: true }]
    selected = ''
  }
  function change(patch) {
    p.spells[index] = { ...spell, ...patch }
  }
  function override(enabled) {
    change({ custom: enabled ? { shape: 'one', radius: 10, dice: '', save: '', effect: '', count: 1,
      damageType: spellRule(spell).damageType } : null })
  }
  const set = patch => change({ custom: { ...custom, ...patch } })
  const feet = value => Math.round(distanceToFeet(value, $distanceUnit))
</script>

<details>
  <summary>{$t('powers.editor')} · {p.spells.length}</summary>
  <div class="grid">
    {#each abilities as ability}
      <label>{$t('powers.save')} {$t('powers.stats.' + ability)}
        <input type="number" min="-99" max="99" required bind:value={p.saves[ability]}/>
      </label>
    {/each}
    <label>{$t('powers.athletics')}
      <input type="number" min="-99" max="99" required bind:value={p.athletics}/>
    </label>
    <label>{$t('rescue.medicine')}
      <input type="number" min="-99" max="99" required bind:value={p.medicine}/>
    </label>
  </div>
  <label class="check"><input type="checkbox" bind:checked={p.humanoid} />{$t('powers.humanoid')}</label>
  <div class="bar">
    <select aria-label={$t('powers.catalog')} bind:value={selected}>
      <option value="">{$t('powers.catalog')}</option>
      {#each catalog as s}<option value={s.id}>{s.name} · {s.level}</option>{/each}
    </select>
    <button class="btn" type="button" disabled={!selected} on:click={add}>{$t('powers.add')}</button>
  </div>
  {#if p.spells.length}
    <select aria-label={$t('powers.profile')} bind:value={index}>
      {#each p.spells as row, i}<option value={i}>{row.name}</option>{/each}
    </select>
  {/if}
  {#if spell}
    <div class="grid">
      <label>{$t('powers.dc')}<input type="number" required min="1" max="99" bind:value={p.spells[index].dc}/></label>
      <label>{$t('encounter.hit')}<input type="number" required min="-99" max="99" bind:value={p.spells[index].hit}/></label>
      <label>{$t('attacks.range')} ({$distanceUnit})<input type="number" min="0" step="any" required
        value={feetToDistanceNumber(spell.range, $distanceUnit)} on:change={e => change({ range: feet(e.currentTarget.value) })}/></label>
      <label>{$t('encounter.round')}<input type="number" min="1" max="14400" required bind:value={p.spells[index].rounds}/></label>
    </div>
    {#if spell.level}<label class="check"><input type="checkbox" bind:checked={p.spells[index].atWill}/>{$t('powers.atWill')}</label>{/if}
    <label class="check"><input type="checkbox" bind:checked={p.spells[index].focus}/>{$t('powers.focus')}</label>
    {#if spell.cost === 'reaction'}
      <small>{$t('responses.automatic')}</small>
    {:else}
      <label class="check"><input type="checkbox" checked={!!custom} on:change={e => override(e.currentTarget.checked)}/>{$t('powers.override')}</label>
    {/if}
    {#if custom}
      <div class="grid">
        <label>{$t('powers.shape')}
          <select value={custom.shape} on:change={e => set({ shape: e.currentTarget.value })}>
            {#each shapes as shape}<option value={shape}>{$t('powers.shapes.' + shape)}</option>{/each}
          </select>
        </label>
        {#if ['rays','chosen'].includes(custom.shape)}
          <label>{$t('encounter.quantity')}<input type="number" required min="1" max="32" bind:value={p.spells[index].custom.count}/></label>
        {:else}
          <label>{$t('powers.size')} ({$distanceUnit})<input type="number" min="1" step="any" required
            value={feetToDistanceNumber(custom.radius, $distanceUnit)} on:change={e => set({ radius: feet(e.currentTarget.value) })}/></label>
        {/if}
        <label>{$t('powers.formula')}<input maxlength="180" placeholder="2d6" bind:value={p.spells[index].custom.dice}/></label>
        <label>{$t('wards.type')}<DamageSelect bind:value={p.spells[index].custom.damageType}/></label>
        <label>{$t('powers.save')}
          <select bind:value={p.spells[index].custom.save}>
            <option value="">—</option>
            {#each abilities as a}<option value={a}>{$t('powers.stats.' + a)}</option>{/each}
          </select>
        </label>
        <label>{$t('powers.effect')}
          <select bind:value={p.spells[index].custom.effect}>
            <option value="">—</option>
            {#each selectableEffects as key}<option value={key}>{$t('powers.effects.' + key)}</option>{/each}
          </select>
        </label>
      </div>
      {#each ['attack','heal','half','repeat'] as field}
        <label class="check"><input type="checkbox" bind:checked={p.spells[index].custom[field]}/>{$t('powers.' + field)}</label>
      {/each}
    {:else if spellRule(spell).manual}
      <small>{$t('powers.manual')}</small>
    {/if}
    <button class="btn btn-danger" type="button" on:click={() => { p.spells = p.spells.filter((_, i) => i !== index); index = 0 }}>
      {$t('common.remove')} · {spell.name}
    </button>
  {/if}
</details>

<style>
  details { min-width: 0; font-size: 14px; }
  summary { cursor: pointer; margin-bottom: 10px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(112px, 1fr)); gap: 8px; align-items: end; }
  .bar, .check { display: flex; align-items: center; gap: 8px; margin-block: 10px; }
  label { display: grid; min-width: 0; gap: 4px; font-size: 13px; font-weight: 600; }
  input, select { font-size: 15px; min-width: 0; width: 100%; }
  input[type=checkbox] { width: 18px; height: 18px; }
  small { display: block; margin-bottom: 8px; color: var(--text-muted); }
</style>
