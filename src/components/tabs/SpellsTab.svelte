<script>
  import { spellAttack } from '../../lib/rollRules.js'
  import { useDice } from '../../stores/dice.js'
  import ResourcePips from '../ui/ResourcePips.svelte'
  import { getCharacterResourcePools } from '../../lib/resources.js'
  import { baseId } from '../../lib/data/sourceIndex.js'
  import SourceBadges from '../ui/SourceBadges.svelte'
  import { selectedSources } from '../../lib/catalogChoices.js'
  import CustomLabel from '../ui/CustomLabel.svelte'
  import { fromCustomModel } from '../../lib/sheetEntries.js'
  import EntryActions from '../ui/EntryActions.svelte'
  import EntryEditor from '../ui/EntryEditor.svelte'
  import { revealEntry } from '../ui/revealEntry.js'
  import RuleIcon from '../ui/RuleIcon.svelte'
  import { openManual } from '../ui/manual.js'
  import { character, updateCharacter } from '../../stores/character.js'
  import { getSpellSaveDC, getSpellAttackBonus, formatMod } from '../../lib/dndCalc.js'
  import { getSpellSlotTotals } from '../../lib/spellcasting.js'
  import { t } from '../../i18n/index.js'
  import Modal from '../ui/Modal.svelte'
  import Toggle from '../ui/Toggle.svelte'
  import AddActions from '../ui/AddActions.svelte'
  import SpellPicker from '../popups/SpellPicker.svelte'
  import { toCharacterSpell } from '../../lib/spellCatalog.js'
  import { getClass, findSpell } from '../../lib/dataAccess.js'
  import PanelEditToggle from '../ui/PanelEditToggle.svelte'
  import { distanceUnit } from '../../stores/distance.js'
  import { formatDistance } from '../../lib/distance.js'
  import Concentration from './Concentration.svelte'

  const openDice = useDice()
  export let onCheck

  $: c = $character
  $: freeCasts = getCharacterResourcePools(c).filter(pool => pool.spell)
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

  let editing = false
  let spellList
  let editor = null
  let reading = null
  const inspect = (spell, button) => {
    if (spell.catalogId && findSpell(spell.catalogId)) openManual({ type: 'spell', id: spell.catalogId }, button)
    else reading = spell
  }
  const save = entry => {
    if (editor.copy || !editor.entry) updateCharacter({ spellcasting: { ...c.spellcasting, spells: [...c.spellcasting.spells, entry] } })
    else updateSpell(entry.id, entry)
    editor = null
    revealEntry(spellList, entry.id)
  }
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

  let showPicker = false
  $: casterClassIds = (c.classes ?? []).filter((e) => getClass(e.classId)?.spellcasting).map((e) => e.classId)
  $: ownedCatalogIds = (c.spellcasting.spells ?? []).map(s => s.customRef ? '~spells.' + s.customRef.id : s.catalogId).filter(Boolean)
  const addFromCatalog = (spell) => {
    const entry = spell.customGroup ? fromCustomModel('spells', spell.model) : toCharacterSpell(spell, { prepared: false })
    updateCharacter({ spellcasting: { ...c.spellcasting, spells: [...c.spellcasting.spells, entry] } })
  }

  const updateSpell = (id, changes) => {
    const spells = c.spellcasting.spells.map(s => s.id === id ? { ...s, ...changes } : s)
    updateCharacter({ spellcasting: { ...c.spellcasting, spells } })
  }

  const removeSpell = (id) => {
    updateCharacter({ spellcasting: { ...c.spellcasting, spells: c.spellcasting.spells.filter(s => s.id !== id) } })
  }

  const toggleSlotUsed = (key, i) => {
    const row = slotRows.find((r) => r.key === key)
    if (!row) return
    const used = i < row.used ? i : Math.min(row.total, row.used + 1)
    updateCharacter({ spellcasting: { ...c.spellcasting, slots: { ...storedSlots, [key]: { used } } } }, c)
  }
</script>

<div class="stack spell-panels">
  <Concentration {onCheck} />
  <div class="card pad">
    <div class="row panel-head">
      <div class="section-title flush"><RuleIcon type="spell" /> {$t('spells.spellcasting')}</div>
      <PanelEditToggle editing={editingSpellStats} on:toggle={(event) => editingSpellStats = event.detail} />
    </div>
    <div class="row gap-xl wrap" class:spell-values={!editingSpellStats}>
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
        {:else if atkBonus !== null}
          <button type="button" class="btn keep-label stat-value" aria-haspopup="dialog" aria-label={$t('dice.spellAttack') + ' ' + formatMod(atkBonus)}
            on:click={() => openDice(spellAttack(c))}><RuleIcon type="dice" />{formatMod(atkBonus)}</button>
        {:else}<div class="stat-value">—</div>{/if}
      </div>
    </div>
  </div>

  <div class="card pad">
    <div class="section-title"><RuleIcon type="gem" /> {$t('spells.slots')}</div>
    {#each slotRows as slot (slot.key)}
      <div class="row slot-row">
        <span class="slot-label">{slot.label}</span>
        <div class="row gap-s wrap">
          {#each Array(slot.total) as _, i}
            <button class="dot-toggle" class:filled={i < slot.used} aria-pressed={i < slot.used}
              aria-label={`${slot.label} ${i + 1}`} on:click={() => toggleSlotUsed(slot.key, i)}></button>
          {/each}
        </div>
        <span class="meta">{slot.total - slot.used}/{slot.total}</span>
      </div>
    {:else}
      <p class="note-empty">{$t('spells.noSlotsYet')}</p>
    {/each}
  </div>

  <div class="card pad spell-list" bind:this={spellList}>
    <div class="row panel-head wrap">
      <div class="section-title flush"><RuleIcon type="book" /> {$t('spells.spellList')}</div>
      <PanelEditToggle {editing} on:toggle={e => editing = e.detail} />
    </div>

    {#if editing || !c.spellcasting.spells.length}
      <AddActions on:manual={() => showPicker = true} on:custom={() => editor = {}} />
    {/if}
    {#if c.spellcasting.spells.length === 0}
      <p class="note-empty">{$t('spells.noSpellsYet')}</p>
    {/if}

    <div class="stack gap-xs">
      {#each c.spellcasting.spells as spell (spell.id)}
        {@const pool = freeCasts.find(p => p.spell === baseId(spell.catalogId))}
        {@const name = spell.name || $t('common.unnamed')}
        <article class="spell-row" data-id={spell.id}>
          <button type="button" class="spell-name" aria-haspopup="dialog" on:click={event => inspect(spell, event.currentTarget)}>
            <RuleIcon type={spell.catalogId && findSpell(spell.catalogId) ? 'book' : 'spell'} size={18} />
            <span>
              <strong>{name}</strong>
              {#if !spell.catalogId}<CustomLabel entry={spell} />
              {:else}<SourceBadges sources={selectedSources('spell', spell.catalogId)} saved={c.meta?.catalogRefs?.['spells/' + spell.catalogId]} />{/if}
              <small>{[LEVEL_LABELS[spell.level], spell.school].filter(Boolean).join(' · ')}</small>
              {#if spell.concentration || spell.ritual}
                <small class="flags">{[spell.concentration && $t('spells.concentrationLabel'), spell.ritual && $t('spells.ritualLabel')].filter(Boolean).join(' · ')}</small>
              {/if}
            </span>
          </button>
          {#if !editing}
            {#if spell.ability && spell.ability !== c.spellcasting.ability}
              {@const special = spellAttack(c, spell)}
              <button class="btn btn-compact keep-label" aria-haspopup="dialog" aria-label={$t('dice.spellAttack') + ' · ' + name}
                on:click={() => openDice(special)}><RuleIcon type="target" />{formatMod(special.bonus)}</button>
            {/if}
            <button class="btn btn-compact" aria-haspopup="dialog" aria-label={$t('dice.spell') + ' · ' + name}
              on:click={() => openDice({ kind: 'spell', name, spell })}><RuleIcon type="dice" /></button>
          {/if}
          {#if pool}
            <ResourcePips {pool} title={name} />
          {:else if spell.level > 0}
            <Toggle class="spell-prepared" checked={spell.prepared} title={$t('spells.preparedTitle')}
              on:change={(e) => updateSpell(spell.id, { prepared: e.detail })}>{$t('spells.preparedTitle')}</Toggle>
          {/if}
          {#if editing}
            <div class="row-actions">
              <EntryActions official={!!spell.catalogId} {name} on:copy={() => editor = { entry: spell, copy: true }}
                on:edit={() => editor = { entry: spell }} on:remove={() => removeSpell(spell.id)} />
            </div>
          {/if}
        </article>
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
  .spell-values { gap: 0; }
  .spell-values .spell-stat { min-width: 0; flex: 1; text-align: center; }
  .spell-values .spell-stat + .spell-stat { border-left: 1px solid var(--border); }
  .spell-values .stat-value { color: var(--ink); font-size: 23px; }
  .spell-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 9px 0; border-bottom: 1px solid var(--border); scroll-margin-block: 60px 100px; }
  .spell-name { display: flex; align-items: center; min-height: 48px; gap: 10px; min-width: 0; flex: 1 1 130px; padding: 0; border: 0; background: none; text-align: left; cursor: pointer; color: color-mix(in srgb, var(--accent) 70%, var(--text)); font: 400 15px/1.35 var(--font-body); overflow-wrap: anywhere; }
  .spell-name :global(svg) { flex-shrink: 0; }
  small { display: block; color: var(--text-muted); font-size: 13px; margin-top: 3px; }
  .flags { color: var(--text); }
  .spell-name:hover strong { text-decoration: underline; }
  .spell-row :global(.spell-prepared) { min-height: 42px; padding: 5px 10px; font-size: 13px; }
  .row-actions { flex-basis: 100%; }
  .slot-row { gap: 10px; padding: 4px 0; }
  .slot-label { min-width: 38px; font: 600 14px var(--font-heading); }
  .slot-row .meta { margin-left: auto; font-size: 13px; }
  .slot-row .dot-toggle { border-radius: 30%; }
  .slot-row .dot-toggle.filled::after { content: '✦'; color: var(--accent-text); font-size: 16px; }
  .description { white-space: pre-line; line-height: 1.6; }
  .facts { display: grid; gap: 6px; margin-bottom: 12px; }
</style>

{#if editor}
  <EntryEditor kind="spell" {...editor} on:save={e => save(e.detail)} on:close={() => editor = null} />
{/if}
{#if reading}
  <Modal title={reading.name || $t('common.unnamed')} on:close={() => reading = null}>
    <div class="facts">
      <strong>{[LEVEL_LABELS[reading.level], reading.school, reading.concentration && $t('spells.concentrationLabel'), reading.ritual && $t('spells.ritualLabel')].filter(Boolean).join(' · ')}</strong>
      {#each [['fieldCastingTime', reading.castingTime], ['fieldRange', reading.range], ['fieldDuration', reading.duration], ['fieldComponents', reading.components]] as [label, value]}
        {#if value}<div><span class="field-label">{$t('spells.' + label)}</span> {formatDistance(value, $distanceUnit)}</div>{/if}
      {/each}
    </div>
    <p class="description">{formatDistance(reading.description, $distanceUnit) || $t('common.noDescription')}</p>
  </Modal>
{/if}

{#if showPicker}
  <SpellPicker owned={ownedCatalogIds} classIds={casterClassIds} on:add={(e) => addFromCatalog(e.detail)} on:close={() => showPicker = false} />
{/if}
