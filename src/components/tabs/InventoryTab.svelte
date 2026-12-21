<script>
  import RuleIcon from '../ui/RuleIcon.svelte'
  import CustomLabel from '../ui/CustomLabel.svelte'
  import { v4 as uuidv4 } from 'uuid'
  import { character, updateCharacter, addArrayItem, removeArrayItem, updateArrayItem } from '../../stores/character.js'
  import { getCarryingCapacity } from '../../lib/dndCalc.js'
  import { canDeplete, itemSupply } from '../../lib/combatSupplies.js'
  import { combatEquipment } from '../../lib/combatEquipment.js'
  import { combatPatch } from '../../lib/combat.js'
  import { t, format, locale } from '../../i18n/index.js'
  import ItemPicker from '../popups/ItemPicker.svelte'
  import PanelEditToggle from '../ui/PanelEditToggle.svelte'
  import AddActions from '../ui/AddActions.svelte'
  import EntryActions from '../ui/EntryActions.svelte'
  import EntryEditor from '../ui/EntryEditor.svelte'
  import RuleLink from '../ui/RuleLink.svelte'
  import { getWeapon } from '../../lib/dataAccess.js'
  import { attackFromWeapon, isWeaponProficient, customWeaponFor } from '../../lib/characterBuilder.js'
  import { itemReference, personalWeaponPatch, fromCustomModel } from '../../lib/sheetEntries.js'
  import { revealEntry } from '../ui/revealEntry.js'

  $: c = $character
  $: totalWeight = c.equipment.reduce((sum, i) => sum + (i.weight || 0) * (i.qty ?? 1), 0)
  $: maxWeight = getCarryingCapacity(c)
  $: equippedItems = c.equipment.filter(item => item.equipped)
  $: storedItems = c.equipment.filter(item => !item.equipped)
  $: handItems = new Map(combatEquipment(c).items.filter(row => row.key && row.field === 'equipment').map(row => [row.item.id, row]))
  let editingInventory = false

  const CURRENCY_KEYS = ['pp', 'gp', 'ep', 'sp', 'cp']
  $: CURRENCIES = CURRENCY_KEYS.map((key) => ({ key, label: $t(`inventory.coin.${key}`) }))
  $: nf = new Intl.NumberFormat($locale, { maximumFractionDigits: 1 })

  const updateCurrency = (key, value) => {
    updateCharacter({ currency: { ...c.currency, [key]: Math.max(0, Number(value)) } })
  }

  function toggleEquipment(item) {
    const row = handItems.get(item.id)
    if (row && c.combat) return
    // Outside combat, use an available hand without displacing another weapon.
    if (row && !item.equipped) {
      const change = combatPatch(c, 'draw/' + row.key)
      if (change) return updateCharacter(change)
    }
    updateArrayItem('equipment', item.id, { equipped: !item.equipped })
  }

  function setQuantity(item, input) {
    const qty = Math.max(Number(input.min), Math.floor(input.valueAsNumber))
    if (!Number.isSafeInteger(qty)) {
      input.value = item.qty ?? 1
      return
    }
    input.value = qty
    const updates = { qty }
    if (!qty) {
      updates.equipped = false
      if (item.kitUsesSpent) updates.kitUsesSpent = 0
    }
    updateArrayItem('equipment', item.id, updates)
  }

  let showPicker = false
  const addFromCatalog = (item) => {
    if (item.customGroup === 'weapons') {
      showPicker = false
      editor = { kind: 'attack', adding: true, entry: customWeaponFor(c, item.model), gear: { weight: item.weight, qty: 1 } }
      return
    }
    if (item.customGroup) return addArrayItem('equipment', fromCustomModel(item.customGroup, item.model))
    const pack = item.pack ? `${$t('inventory.contains')}: ${item.pack.map((p) => `${p.quantity > 1 ? p.quantity + ' ' : ''}${p.name}`).join(', ')}` : ''
    addArrayItem('equipment', { id: uuidv4(), name: item.name, qty: item.bundle ?? 1, weight: item.weight ?? 0, equipped: false, notes: pack, ref: item.id })
  }
  let editor = null
  let inventory
  function editItem(item, copy) {
    const linked = c.attacks.find(attack => attack.equipmentId === item.id && attack.custom)
    const weapon = copy && getWeapon(item.ref)
    if (weapon) {
      const proficient = c.weaponProficiencies.includes(weapon.category) || c.classes.some(cl => isWeaponProficient(cl.classId, weapon))
      editor = { kind: 'attack', entry: attackFromWeapon(weapon, c.abilities, proficient), gear: item, copy: true }
    } else if (linked) {
      editor = { kind: 'attack', entry: linked, gear: item }
    } else editor = { kind: 'item', entry: item, copy }
  }
  function save(entry) {
    let id = entry.id
    if (editor.kind === 'attack') {
      const patch = personalWeaponPatch(c, entry)
      id = patch.attacks.find(attack => attack.id === entry.id).equipmentId
      updateCharacter(patch)
    } else if (editor.copy || !editor.entry) addArrayItem('equipment', entry)
    else updateArrayItem('equipment', entry.id, entry)
    editor = null
    revealEntry(inventory, id)
  }
</script>

<div class="stack" bind:this={inventory}>
  <div class="card pad">
    <div class="section-title"><RuleIcon type="coins" /> {$t('inventory.currency')}</div>
    <div class="coins">
      {#each CURRENCIES as cur}
        <label class="coin-cell">
          <span class="field-label" data-coin={cur.key}>{cur.label}</span>
          <input class="fill center" type="number" min="0" value={c.currency[cur.key]} on:change={(e) => updateCurrency(cur.key, e.target.value)} />
        </label>
      {/each}
    </div>
  </div>

  <div class="card pad backpack">
    <div class="row inventory-header panel-head">
      <div class="section-title flush"><RuleIcon type="gear" /> {$t('inventory.equipment')}</div>
      <div class="row inventory-header-actions gap-m">
        <span class="weight-total" class:over={totalWeight > maxWeight}>
          {nf.format(totalWeight)} / {nf.format(maxWeight)} kg
        </span>
        <div class="row inventory-actions gap-m wrap inventory-actions-end">
          <PanelEditToggle editing={editingInventory} on:toggle={(event) => editingInventory = event.detail} />
        </div>
      </div>
    </div>

    {#if editingInventory || !c.equipment.length}
      <AddActions weapon on:manual={() => showPicker = true} on:custom={() => editor = { kind: 'item' }}
        on:weapon={() => editor = { kind: 'attack', gear: { qty: 1, weight: 0 } }} />
    {/if}
    {#each [
      { key: 'equipped', label: $t('inventory.equipped'), items: equippedItems },
      { key: 'stored', label: $t('inventory.stored'), items: storedItems },
    ] as group}
      <section class="inventory-group" aria-label={`${group.label} (${group.items.length})`}>
        <h3>{group.label} <span>{group.items.length}</span></h3>
        {#if group.items.length}
          <div class="inventory-items">
            {#each group.items as item (item.id)}
              {@const itemName = item.name || $t('common.unnamed')}
              {@const supply = itemSupply(item)}
              <div class="inventory-item-row" data-id={item.id}>
                <div class="item-info">
                  {#if item.ref}
                    <RuleLink reference={itemReference(item)} name={itemName} />
                  {:else}
                    <strong>{itemName}</strong>{#if item.custom}<CustomLabel entry={item} />{/if}
                    {#if item.description}<p>{item.description}</p>{/if}
                    {#if item.notes}<p>{item.notes}</p>{/if}
                  {/if}
                  {#if supply?.charges}<p>{format($t('turn.uses'), { n: supply.remaining })}</p>{/if}
                </div>
                <div class="amount">
                  {#if editingInventory}
                    <input type="number" min={item.qty === 0 || canDeplete(item) ? 0 : 1} value={item.qty} aria-label={$t('inventory.quantityTitle') + ' · ' + itemName}
                      on:change={e => setQuantity(item, e.target)} />
                  {:else}
                    <span>×{item.qty}</span>
                  {/if}
                  <span>{nf.format(item.weight ?? 0)} kg</span>
                </div>
                {#if c.combat && handItems.has(item.id)}
                  <small>{handItems.get(item.id).sides.map(side => $t('turn.hands.' + side)).join(' · ') || $t('turn.hands.manage')}</small>
                {:else}
                  <button type="button" class="item-equip-toggle" class:active={item.equipped} aria-pressed={item.equipped} disabled={item.qty === 0}
                    aria-label={format($t('sheet.toggleEquip'), { name: itemName })} on:click={() => toggleEquipment(item)}>
                    {item.equipped ? $t('inventory.stowAction') : $t('inventory.equipAction')}
                  </button>
                {/if}
                {#if editingInventory}
                  <div class="row-actions">
                    <EntryActions official={!!item.ref || !item.custom} name={itemName} on:copy={() => editItem(item, true)}
                      on:edit={() => editItem(item, false)} on:remove={() => removeArrayItem('equipment', item.id)} />
                  </div>
                {/if}
              </div>
            {/each}
          </div>
        {:else}
          <p class="inventory-group-empty">{$t(group.key === 'equipped' ? 'inventory.noEquipped' : 'inventory.noStored')}</p>
        {/if}
      </section>
    {/each}
  </div>
</div>

<style>
  .inventory-group { display:grid; gap:6px; margin-top:12px; }
  .inventory-group h3 { display:flex; align-items:center; gap:6px; margin:0; color:var(--text-muted); font:600 11px var(--font-body); letter-spacing:.06em; text-transform:uppercase; }
  .inventory-group h3 span { display:inline-grid; min-width:20px; height:20px; place-items:center; padding:0 5px; border-radius:var(--radius); background:var(--surface-2); font-size:10px; letter-spacing:0; }
  .inventory-group-empty { margin:0; padding:8px 0; color:var(--text-muted); font-size:12px; font-style:italic; }
  .inventory-items { display:grid; gap:4px; }
  .backpack { container-type: inline-size; }
  .inventory-header, .inventory-header-actions { flex-wrap: wrap; }
  .inventory-item-row { display: grid; grid-template-columns: minmax(0, 1fr) auto 112px; align-items: center; gap: 8px 14px; padding: 8px 0; border-bottom: 1px solid var(--border); scroll-margin-block: 60px 100px; }
  .item-info { min-width: 0; overflow-wrap: anywhere; font-size: 14px; }
  .item-info p { color: var(--text-muted); font: 400 13px/1.5 var(--font-body); margin: 4px 0; display: block; white-space: pre-line; }
  .amount { display: flex; align-items: center; gap: 12px; color: var(--text-muted); font-size: 14px; }
  .amount input { width: 70px; }
  .row-actions { grid-column: 1 / -1; }
  @container (max-width: 520px) {
    .inventory-item-row { grid-template-columns: minmax(0, 1fr) auto; gap: 6px; }
    .item-info { grid-column: 1 / -1; }
  }
  .item-equip-toggle { min-height:40px; padding:5px 10px; border:1px solid var(--border); border-radius:var(--radius-sm); background:var(--surface-2); color:var(--text-muted); font:600 12px var(--font-body); white-space:nowrap; cursor:pointer; }
  .item-equip-toggle:disabled { opacity:.55; cursor:default; }
  .item-equip-toggle:enabled:hover, .item-equip-toggle:focus-visible { border-color:var(--accent); color:var(--accent); }
  .item-equip-toggle.active { border-color:var(--accent); background:color-mix(in srgb, var(--accent) 14%, var(--surface)); color:var(--accent); }
  .weight-total { font-size: 12px; color: var(--text-muted); white-space: nowrap; }
  .weight-total.over { color: var(--danger); }
  .inventory-actions-end { justify-content: flex-end; }
  .coins { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: clamp(4px, 1.4vw, 14px); }
  .coin-cell { text-align: center; min-width: 0; }
  .coin-cell .field-label {
    display: flex; justify-content: center; align-items: center; gap: 5px;
    color: var(--text); font-size: 12px; font-weight: 600; margin-bottom: 6px;
  }
  [data-coin="pp"] { --coin: #b7cde6; }
  [data-coin="gp"] { --coin: #f1b942; }
  [data-coin="ep"] { --coin: #dfcd91; }
  [data-coin="sp"] { --coin: #b7bbc7; }
  [data-coin="cp"] { --coin: #cf8559; }
  [data-coin]::before {
    content: ''; width: 14px; height: 14px; border-radius: 50%;
    background: linear-gradient(135deg, white, var(--coin) 50%);
    border: 1px solid color-mix(in srgb, var(--coin) 65%, black);
    box-shadow: inset 0 0 0 2px var(--coin), inset 0 0 0 3px #0003;
  }
  .coin-cell input { min-width: 0; padding-inline: 1px; appearance: textfield; }
  .coin-cell input::-webkit-inner-spin-button { appearance: none; }
</style>

{#if editor}
  <EntryEditor {...editor} on:save={e => save(e.detail)} on:close={() => editor = null} />
{/if}
{#if showPicker}
  <ItemPicker on:add={(e) => addFromCatalog(e.detail)} on:close={() => showPicker = false} />
{/if}
