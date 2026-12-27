<script>
  import { createEventDispatcher } from 'svelte'
  import { v4 as uuid } from 'uuid'
  import { t, format, abilityName } from '../../i18n/index.js'
  import { ABILITIES, MASTERY_RULES, SPELLS, getWeapon } from '../../lib/dataAccess.js'
  import { createCustomFeat } from '../../lib/customFeat.js'
  import { customLibrary, customUnavailable, libraryError, writeModel } from '../../stores/customLibrary.js'
  import { customModel, linkCustom, makeModel, resolveCustom, saveLocalChanges } from '../../lib/customContent.js'
  import { personalCopy } from '../../lib/sheetEntries.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { formatDistance, distanceTextToFeet } from '../../lib/distance.js'
  import Modal from './Modal.svelte'
  import Choice from './Choice.svelte'
  import Toggle from './Toggle.svelte'
  import CustomFeatEditor from './CustomFeatEditor.svelte'

  export let kind
  export let entry = null
  export let copy = false
  export let feat = false
  export let gear = null
  export let shared = false
  export let adding = false
  let publish = !entry || copy
  let busy = false
  let error = ''
  let reset = false

  const dispatch = createEventDispatcher()
  const titles = { feature: 'newFeature', spell: 'customSpell', attack: 'customAttack', item: 'customItem' }
  function blank() {
    const base = { id: uuid(), name: '', custom: true }
    if (feat) return { ...createCustomFeat(), customFeat: true, source: '' }
    if (kind === 'feature') return { ...base, description: '', source: '' }
    if (kind === 'item') return { ...base, qty: 1, weight: 0, equipped: false, notes: '' }
    if (kind === 'spell') return { ...base, level: 0, school: '', castingTime: '', range: '', duration: '',
      components: '', concentration: false, ritual: false, description: '', prepared: false }
    return { ...base, ability: 'str', proficient: true, extraBonus: 0, extraDamageBonus: 0,
      damageDice: '1d6', damageType: '', range: '', properties: '', mastery: '', notes: '' }
  }

  let draft = copy ? personalCopy(kind, entry, format($t('sheet.copyName'), { name: entry.name }))
    : entry ? structuredClone(entry) : blank()
  if (feat) draft.customFeat = true
  const group = draft.customRef?.group ?? (draft.customFeat ? 'feats' : { attack: 'weapons', item: 'items', spell: 'spells', feature: 'traits' }[kind])
  let includeGear = Boolean(gear)
  let weight = gear?.weight ?? draft.weight ?? getWeapon(entry?.weaponId ?? entry?.baseWeaponId)?.weight ?? 0
  let qty = copy ? 1 : gear?.qty ?? 1
  let range = formatDistance(draft.range, $distanceUnit)
  $: title = adding ? $t('custom.addWeapon') : copy ? $t('sheet.copy') : entry ? $t('common.edit') : feat ? $t('customFeat.defaultName') : $t('sheet.' + titles[kind])

  function setArmor(category) {
    const ac = category === 'shields' ? { bonus: 2 } : {
      base: 10, addDex: category !== 'heavy', dexMax: category === 'medium' ? 2 : null,
    }
    draft.armor = category ? { category, ac } : undefined
  }

  function restore() {
    draft = resolveCustom(entry, $customLibrary, true)
    range = formatDistance(draft.range, $distanceUnit)
    weight = draft.weight ?? 0
    reset = true
  }

  async function save() {
    if (busy || !draft.name?.trim()) return
    let saved = { ...draft, name: draft.name.trim() }
    if ((kind === 'spell' || kind === 'attack') && range !== formatDistance(draft.range, $distanceUnit)) {
      saved.range = distanceTextToFeet(range)
    }
    if (kind === 'spell' && !saved.level) saved.prepared = true
    if (kind === 'attack') {
      saved.weight = weight
      if (includeGear) saved.gear = { weight, qty }
    }
    busy = true
    try {
      if (shared || (publish && !$customUnavailable && !draft.customRef)) {
        const model = makeModel(group, saved, shared ? entry?.id : undefined)
        await writeModel(group, model)
        saved = resolveCustom(linkCustom(saved, group, model), $customLibrary)
      } else if (draft.customRef) {
        const previous = reset ? resolveCustom(entry, $customLibrary, true) : entry
        saved = saveLocalChanges(previous, saved, $customLibrary)
      }
      dispatch('save', saved)
    } catch (reason) {
      error = libraryError(reason, $t)
    } finally {
      busy = false
    }
  }
</script>

<Modal {title} wide={kind === 'attack' || kind === 'spell' || !!draft.customFeat} on:close>
  {#if shared}
    <p class="copy-hint">{$t('custom.sharedHint')}</p>
  {:else if draft.customRef}
    <p class="copy-hint">{$t(customModel($customLibrary, draft.customRef) ? 'custom.localHint' : 'custom.missing')}</p>
    {#if draft.customOverrides?.length && customModel($customLibrary, draft.customRef)}
      <button class="btn" type="button" on:click={restore}>{$t('custom.restore')}</button>
    {/if}
  {/if}
  {#if copy}<p class="copy-hint">{$t(kind === 'feature' ? 'sheet.featureCopyHint' : 'sheet.copyHint')}</p>{/if}
  <form class="entry-editor" on:submit|preventDefault={save}>
    {#if draft.customFeat}
      <CustomFeatEditor value={draft} spells={SPELLS} template={shared} on:change={e => draft = e.detail} />
    {:else}
      <label>{$t('features.nameLabel')}<input required bind:value={draft.name} /></label>
      {#if kind === 'item'}
        {#if shared || !draft.customRef}
          <label>{$t('inventory.kind')}
            <select value={draft.armor?.category ?? ''} on:change={e => setArmor(e.currentTarget.value)}>
              <option value="">{$t('reference.item')}</option>
              {#each ['light', 'medium', 'heavy', 'shields'] as category}
                <option value={category}>{$t('reference.armorTypes.' + category)}</option>
              {/each}
            </select>
          </label>
        {/if}
        <div class="fields">
          {#if !shared}<label>{$t('inventory.quantityTitle')}<input type="number" min="1" required bind:value={draft.qty} /></label>{/if}
          <label>{$t('inventory.weightTitle')}<input type="number" min="0" step="any" required bind:value={draft.weight} /></label>
          {#if draft.armor}
            {#if draft.armor.category === 'shields'}
              <label>{$t('sheet.shield')}<input type="number" min="0" required bind:value={draft.armor.ac.bonus} /></label>
            {:else}
              <label>{$t('sheet.armor')}<input type="number" min="0" required bind:value={draft.armor.ac.base} /></label>
            {/if}
          {/if}
        </div>
        {#if !draft.armor && !shared}
          <label>{$t('returning.component')}
            <select bind:value={draft.revivalMaterial}>
              <option value="">—</option>
              <option value="diamond">{$t('returning.diamond')}</option>
              <option value="oil">{$t('returning.oil')}</option>
            </select>
          </label>
          {#if draft.revivalMaterial}
            <label>{$t('returning.value')}<input type="number" min="1" required bind:value={draft.revivalValue}/></label>
          {/if}
        {/if}
      {:else if kind === 'attack'}
        <div class="fields">
          <label>{$t('attacks.damageDice')}<input required bind:value={draft.damageDice} placeholder="1d8" /></label>
          <label>{$t('attacks.damageType')}<input bind:value={draft.damageType} /></label>
          <label>{$t('attacks.range')}<input bind:value={range} /></label>
          <label class="wide">{$t('attacks.properties')}<input bind:value={draft.properties} /></label>
        </div>
        <strong>{$t('attacks.mastery')}</strong>
        <Choice compact label={$t('attacks.mastery')} value={draft.mastery || ''}
          options={[{ value: '', label: $t('attacks.masteryNone') }, ...MASTERY_RULES.map(rule => ({
            value: rule.id, label: rule.name, reference: { type: 'rule', id: rule.id },
          }))]} on:change={event => draft.mastery = event.detail} />
        {#if !shared}
          <strong>{$t('attacks.abilityUsed')}</strong>
          <Choice compact label={$t('attacks.abilityUsed')} value={draft.ability}
            options={ABILITIES.map(ab => ({ value: ab.id, label: abilityName(ab.id) }))}
            on:change={event => draft.ability = event.detail} />
          <Toggle checked={draft.proficient} on:change={e => draft.proficient = e.detail}>{$t('attacks.proficientCheckbox')}</Toggle>
        {/if}
        <div class="fields">
          <label>{$t('attacks.extraAttackBonus')}<input type="number" required bind:value={draft.extraBonus} /></label>
          <label>{$t('attacks.extraDamageBonus')}<input type="number" required bind:value={draft.extraDamageBonus} /></label>
        </div>
        {#if !shared && !gear}
          <Toggle checked={includeGear} on:change={e => includeGear = e.detail}>{$t('sheet.addGear')}</Toggle>
        {/if}
        {#if includeGear}<p class="copy-hint">{$t('sheet.linked')}</p>{/if}
        <div class="fields">
          {#if includeGear}<label>{$t('inventory.quantityTitle')}<input type="number" min={gear?.qty === 0 ? 0 : 1} required bind:value={qty} /></label>{/if}
          <label>{$t('inventory.weightTitle')}<input type="number" min="0" step="any" required bind:value={weight} /></label>
        </div>
      {:else if kind === 'spell'}
        <strong>{$t('spells.fieldLevel')}</strong>
        <Choice compact label={$t('spells.fieldLevel')} value={draft.level}
          options={Array.from({ length: 10 }, (_, value) => ({ value, label: value ? value + '°' : $t('spells.cantrip') }))}
          on:change={event => draft.level = event.detail} />
        <div class="fields">
          <label>{$t('spells.fieldSchool')}<input bind:value={draft.school} /></label>
          <label>{$t('spells.fieldCastingTime')}<input bind:value={draft.castingTime} /></label>
          <label>{$t('spells.fieldRange')}<input bind:value={range} /></label>
          <label>{$t('spells.fieldDuration')}<input bind:value={draft.duration} /></label>
          <label>{$t('spells.fieldComponents')}<input bind:value={draft.components} /></label>
          <div class="buttons">
            <Toggle checked={draft.concentration} on:change={e => draft.concentration = e.detail}>{$t('spells.concentrationLabel')}</Toggle>
            <Toggle checked={draft.ritual} on:change={e => draft.ritual = e.detail}>{$t('spells.ritualLabel')}</Toggle>
          </div>
        </div>
      {/if}
      <label>{$t('features.descriptionLabel')}<textarea rows="3" bind:value={draft.description}></textarea></label>
      {#if !shared && (kind === 'item' || kind === 'attack')}
        <label>{$t('sheet.notes')}<textarea rows="3" bind:value={draft.notes}></textarea></label>
      {/if}
    {/if}
    {#if !shared && !draft.customRef && !$customUnavailable}
      <Toggle checked={publish} on:change={e => publish = e.detail}>{$t('custom.publish')}</Toggle>
    {/if}
    {#if error}<p role="alert">{error}</p>{/if}
    <div class="buttons footer">
      <button type="button" class="btn" on:click={() => dispatch('close')}>{$t('common.cancel')}</button>
      <button type="submit" class="btn btn-accent" disabled={busy || !draft.name?.trim()}>{$t(shared ? 'custom.saveShared' : 'sheet.save')}</button>
    </div>
  </form>
</Modal>

<style>
  .entry-editor, .fields, label { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; min-width: 0; font: 600 14px/1.45 var(--font-body); }
  .fields { grid-template-columns: repeat(auto-fit, minmax(min(230px, 100%), 1fr)); align-items: end; }
  .wide { grid-column: 1 / -1; }
  label { gap: 5px; }
  input, textarea, select { width: 100%; min-width: 0; font: 400 16px/1.45 var(--font-body); }
  .copy-hint { margin: 0 0 16px; color: var(--text-muted); font: 400 14px/1.5 var(--font-body); }
  .buttons { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
  .footer { position: sticky; bottom: 0; padding-block: 10px; background: var(--surface); justify-content: flex-end; border-top: 1px solid var(--border); }
</style>
