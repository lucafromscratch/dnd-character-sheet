<script>
  import Choice from '../ui/Choice.svelte'
  import { v4 as uuidv4 } from 'uuid'
  import { character, updateCharacter } from '../../stores/character.js'
  import { getSpellSaveDC, getSpellAttackBonus, formatMod } from '../../lib/dndCalc.js'
  import { getSpellSlotTotals } from '../../lib/spellcasting.js'
  import { t } from '../../i18n/index.js'
  import Modal from '../ui/Modal.svelte'
  import Toggle from '../ui/Toggle.svelte'
  import AddActions from '../ui/AddActions.svelte'
  import RemoveButton from '../ui/RemoveButton.svelte'
  import SpellPicker from '../popups/SpellPicker.svelte'
  import { toCharacterSpell } from '../../lib/spellCatalog.js'
  import { getClass } from '../../lib/dataAccess.js'
  import PanelEditToggle from '../ui/PanelEditToggle.svelte'
  import { distanceUnit } from '../../stores/distance.js'
  import { formatDistance, distanceTextToFeet } from '../../lib/distance.js'

  $: c = $character
  $: dc = getSpellSaveDC(c)
  $: atkBonus = getSpellAttackBonus(c)
  // Gli slot totali si ricavano dalla classe e dal livello; sulla scheda si salva solo quanti ne sono stati usati.
  $: storedSlots = c.spellcasting.slots || {}
  $: totals = getSpellSlotTotals(c.classes)
  $: slotRows = [
    ...totals.slots.flatMap((total, index) => (total > 0 ? [{ key: index + 1, label: LEVEL_LABELS[index + 1], total }] : [])),
    ...(totals.pact ? [{ key: 'pact', label: `${$t('spells.pact')} ${totals.pact.level}°`, total: totals.pact.count }] : []),
  ].map((row) => ({ ...row, used: Math.min(storedSlots[row.key]?.used ?? 0, row.total) }))

  $: LEVEL_LABELS = [$t('spells.cantrip'), ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `${n}°`)]

  let editingSpell = null // the spell object currently shown in the modal (view + edit combined for now)
  let editingSpellStats = false

  const setSpellStat = (key, value) => {
    const parsed = Number(value)
    if (!Number.isFinite(parsed)) return
    updateCharacter({
      spellcasting: {
        ...c.spellcasting,
        manualStats: {
          ...(c.spellcasting.manualStats || {}),
          [key]: Math.max(key === 'attackBonus' ? -20 : 0, Math.min(key === 'attackBonus' ? 30 : 40, parsed)),
        },
      },
    })
  }

  const resetSpellStat = (key) => {
    const manualStats = { ...(c.spellcasting.manualStats || {}) }
    delete manualStats[key]
    updateCharacter({ spellcasting: { ...c.spellcasting, manualStats } })
  }

  const emptySpell = () => ({
    id: uuidv4(), name: '', level: 0, school: '', castingTime: '', range: '',
    components: '', duration: '', concentration: false, ritual: false,
    description: '', prepared: false,
  })

  const addSpell = () => {
    const s = emptySpell()
    updateCharacter({ spellcasting: { ...c.spellcasting, spells: [...c.spellcasting.spells, s] } })
    editingSpell = s
  }

  let showPicker = false
  $: casterClassIds = (c.classes ?? []).filter((e) => getClass(e.classId)?.spellcasting).map((e) => e.classId)
  $: ownedCatalogIds = (c.spellcasting.spells ?? []).map((s) => s.catalogId).filter(Boolean)
  const addFromCatalog = (spell) => {
    updateCharacter({ spellcasting: { ...c.spellcasting, spells: [...c.spellcasting.spells, toCharacterSpell(spell, { prepared: false })] } })
  }

  const updateSpell = (id, changes) => {
    const spells = c.spellcasting.spells.map(s => s.id === id ? { ...s, ...changes } : s)
    updateCharacter({ spellcasting: { ...c.spellcasting, spells } })
    if (editingSpell?.id === id) editingSpell = { ...editingSpell, ...changes }
  }

  const removeSpell = (id) => {
    updateCharacter({ spellcasting: { ...c.spellcasting, spells: c.spellcasting.spells.filter(s => s.id !== id) } })
    if (editingSpell?.id === id) editingSpell = null
  }

  const toggleSlotUsed = (key, i) => {
    const row = slotRows.find((r) => r.key === key)
    if (!row) return
    const used = i < row.used ? i : Math.min(row.total, row.used + 1)
    updateCharacter({ spellcasting: { ...c.spellcasting, slots: { ...storedSlots, [key]: { used } } } })
  }
</script>

<div class="stack spell-panels">
  <div class="card pad">
    <div class="row panel-head">
      <div class="section-title flush">{$t('spells.spellcasting')}</div>
      <PanelEditToggle editing={editingSpellStats} on:toggle={(event) => editingSpellStats = event.detail} />
    </div>
    <div class="row gap-xl wrap">
      <div class="spell-stat">
        <span class="field-label">{$t('spells.saveDC')}</span>
        {#if editingSpellStats}
          <div class="row gap-s">
            <input class="stat-input" type="number" min="0" max="40" value={dc ?? ''} on:change={(event) => setSpellStat('saveDC', event.currentTarget.value)} />
            {#if c.spellcasting.manualStats?.saveDC !== undefined}<button class="btn btn-compact" on:click={() => resetSpellStat('saveDC')}>{$t('spells.useAutomatic')}</button>{/if}
          </div>
        {:else}<div class="stat-value">{dc ?? '—'}</div>{/if}
      </div>
      <div class="spell-stat">
        <span class="field-label">{$t('spells.attackBonus')}</span>
        {#if editingSpellStats}
          <div class="row gap-s">
            <input class="stat-input" type="number" min="-20" max="30" value={atkBonus ?? ''} on:change={(event) => setSpellStat('attackBonus', event.currentTarget.value)} />
            {#if c.spellcasting.manualStats?.attackBonus !== undefined}<button class="btn btn-compact" on:click={() => resetSpellStat('attackBonus')}>{$t('spells.useAutomatic')}</button>{/if}
          </div>
        {:else}<div class="stat-value">{atkBonus !== null ? formatMod(atkBonus) : '—'}</div>{/if}
      </div>
    </div>
  </div>

  <div class="card pad">
    <div class="section-title">{$t('spells.slots')}</div>
    {#each slotRows as slot (slot.key)}
      <div class="row slot-row">
        <span class="slot-label">{slot.label}</span>
        <div class="row gap-s wrap">
          {#each Array(slot.total) as _, i}
            <button class="dot-toggle {i < slot.used ? 'filled' : ''}" aria-label={`${slot.label} ${i + 1}`} on:click={() => toggleSlotUsed(slot.key, i)}></button>
          {/each}
        </div>
        <span class="meta">{slot.total - slot.used}/{slot.total}</span>
      </div>
    {:else}
      <p class="note-empty">{$t('spells.noSlotsYet')}</p>
    {/each}
  </div>

  <div class="card pad spell-list">
    <div class="row panel-head wrap">
      <div class="section-title flush">{$t('spells.spellList')}</div>
      <AddActions on:manual={() => showPicker = true} on:custom={addSpell} />
    </div>

    {#if c.spellcasting.spells.length === 0}
      <p class="note-empty">{$t('spells.noSpellsYet')}</p>
    {/if}

    <div class="stack gap-xs">
      {#each c.spellcasting.spells as spell (spell.id)}
        <div class="row spell-row">
          {#if spell.level > 0}
            <Toggle class="spell-prepared" checked={spell.prepared} title={$t('spells.preparedTitle')} on:change={(e) => updateSpell(spell.id, { prepared: e.detail })}>{$t('spells.preparedTitle')}</Toggle>
          {/if}
          <button class="row print-value spell-name" on:click={() => editingSpell = spell}>
            <span class="item-title">{spell.name || $t('common.unnamed')}</span>
            <span class="meta">{LEVEL_LABELS[spell.level]}</span>
            {#if spell.concentration}<span class="item-tag item-tag-info">C</span>{/if}
            {#if spell.ritual}<span class="item-tag">R</span>{/if}
          </button>
          <RemoveButton label={`${$t('common.delete')} ${spell.name}`} on:click={() => removeSpell(spell.id)} />
        </div>
      {/each}
    </div>
  </div>
</div>

<style>
  @media (min-width: 1100px) {
    .spell-panels { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.6fr); grid-template-rows: auto 1fr; align-items: start; }
    .spell-panels > .spell-list { grid-column: 2; grid-row: 1 / 3; }
  }
  .spell-stat { min-width: 150px; }
  .spell-row { gap: 8px; padding: 6px 8px; border-bottom: 1px dotted var(--border); }
  .spell-name { flex: 1; flex-wrap: wrap; overflow-wrap: anywhere; gap: 8px; min-width: 0; padding: 0; border: 0; background: none; color: var(--text); text-align: left; cursor: pointer; }
  .spell-row :global(.spell-prepared) { min-width: 96px; min-height: 30px; padding: 3px 10px; font-size: 12px; }
  .slot-row { gap: 10px; padding: 4px 0; }
  .slot-label { min-width: 48px; font: 12px var(--font-heading); }
  .item-title { font-weight: 600; font-size: 13px; }
  .item-tag { font-size: 10px; color: var(--text-muted); }
  .item-tag-info { color: var(--info); }
  .spell-flags { gap: 12px; align-items: flex-end; padding-bottom: 8px; }
</style>

{#if editingSpell}
  <Modal wide title={editingSpell.name || $t('common.unnamed')} on:close={() => editingSpell = null}>
    <div class="grid-2col gap-m mb-s">
      <div><span class="field-label">{$t('spells.fieldName')}</span><input class="fill" value={editingSpell.name} on:change={(e) => updateSpell(editingSpell.id, { name: e.target.value })} /></div>
      <div><span class="field-label">{$t('spells.fieldLevel')}</span>
        <Choice compact label={$t('spells.fieldLevel')} value={editingSpell.level}
          options={LEVEL_LABELS.map((label, value) => ({ value, label }))}
          on:change={event => updateSpell(editingSpell.id, { level: event.detail })} />
      </div>
      <div><span class="field-label">{$t('spells.fieldSchool')}</span><input class="fill" value={editingSpell.school} on:change={(e) => updateSpell(editingSpell.id, { school: e.target.value })} /></div>
      <div><span class="field-label">{$t('spells.fieldCastingTime')}</span><input class="fill" value={editingSpell.castingTime} on:change={(e) => updateSpell(editingSpell.id, { castingTime: e.target.value })} placeholder={$t('spells.placeholderCastingTime')} /></div>
      <div><span class="field-label">{$t('spells.fieldRange')}</span><input class="fill" value={formatDistance(editingSpell.range, $distanceUnit)} on:change={(e) => updateSpell(editingSpell.id, { range: distanceTextToFeet(e.target.value) })} placeholder={$distanceUnit === 'm' ? '18 m' : '60 ft'} /></div>
      <div><span class="field-label">{$t('spells.fieldDuration')}</span><input class="fill" value={editingSpell.duration} on:change={(e) => updateSpell(editingSpell.id, { duration: e.target.value })} placeholder={$t('spells.placeholderDuration')} /></div>
      <div><span class="field-label">{$t('spells.fieldComponents')}</span><input class="fill" value={editingSpell.components} on:change={(e) => updateSpell(editingSpell.id, { components: e.target.value })} placeholder={$t('spells.placeholderComponents')} /></div>
      <div class="row spell-flags">
        <Toggle checked={editingSpell.concentration} on:change={(e) => updateSpell(editingSpell.id, { concentration: e.detail })}>{$t('spells.concentrationLabel')}</Toggle>
        <Toggle checked={editingSpell.ritual} on:change={(e) => updateSpell(editingSpell.id, { ritual: e.detail })}>{$t('spells.ritualLabel')}</Toggle>
      </div>
    </div>
    <span class="field-label">{$t('spells.descriptionLabel')}</span>
    <textarea class="fill" rows="4" value={editingSpell.description} on:change={(e) => updateSpell(editingSpell.id, { description: e.target.value })}></textarea>
  </Modal>
{/if}

{#if showPicker}
  <SpellPicker owned={ownedCatalogIds} classIds={casterClassIds} on:add={(e) => addFromCatalog(e.detail)} on:close={() => showPicker = false} />
{/if}
