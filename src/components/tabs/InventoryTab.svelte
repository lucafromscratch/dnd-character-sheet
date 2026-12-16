<script>
  import { v4 as uuidv4 } from 'uuid'
  import { character, updateCharacter, addArrayItem, removeArrayItem, updateArrayItem } from '../../stores/character.js'
  import { getCarryingCapacity } from '../../lib/dndCalc.js'
  import { t, gameDataText, locale } from '../../i18n/index.js'
  import ItemPicker from '../popups/ItemPicker.svelte'
  import PanelEditToggle from '../ui/PanelEditToggle.svelte'
  import AddActions from '../ui/AddActions.svelte'
  import RemoveButton from '../ui/RemoveButton.svelte'

  $: c = $character
  $: totalWeight = c.equipment.reduce((sum, i) => sum + (i.weight || 0) * (i.qty || 1), 0)
  $: maxWeight = getCarryingCapacity(c)
  $: equippedItems = c.equipment.filter(item => item.equipped)
  $: storedItems = c.equipment.filter(item => !item.equipped)
  let editingInventory = false

  const CURRENCY_KEYS = ['pp', 'gp', 'ep', 'sp', 'cp']
  $: CURRENCIES = CURRENCY_KEYS.map((key) => ({ key, label: $t(`inventory.coin.${key}`) }))
  $: nf = new Intl.NumberFormat($locale, { maximumFractionDigits: 1 })

  const updateCurrency = (key, value) => {
    updateCharacter({ currency: { ...c.currency, [key]: Math.max(0, Number(value)) } })
  }

  let showPicker = false
  const addFromCatalog = (item) => {
    const pack = item.pack ? `${$t('inventory.contains')}: ${item.pack.map((p) => `${p.quantity > 1 ? p.quantity + ' ' : ''}${p.name}`).join(', ')}` : ''
    addArrayItem('equipment', { id: uuidv4(), name: item.name, qty: item.bundle ?? 1, weight: item.weight ?? 0, equipped: false, notes: pack, ref: item.id })
  }
  const addItem = () => addArrayItem('equipment', { id: uuidv4(), name: '', qty: 1, weight: 0, equipped: false, notes: '' })
</script>

<div class="stack">
  <div class="card pad">
    <div class="section-title">{$t('inventory.currency')}</div>
    <div class="row gap-m wrap">
      {#each CURRENCIES as cur}
        <div class="coin-cell">
          <span class="field-label">{cur.label}</span>
          <input class="fill center" type="number" min="0" value={c.currency[cur.key]} on:change={(e) => updateCurrency(cur.key, e.target.value)} />
        </div>
      {/each}
    </div>
  </div>

  <div class="card pad">
    <div class="row inventory-header panel-head">
      <div class="section-title flush">{$t('inventory.equipment')}</div>
      <div class="row inventory-header-actions gap-m">
        <span class="weight-total" class:over={totalWeight > maxWeight}>
          {nf.format(totalWeight)} / {nf.format(maxWeight)} kg
        </span>
        <div class="row inventory-actions gap-m wrap inventory-actions-end">
          {#if editingInventory}
            <AddActions on:manual={() => showPicker = true} on:custom={addItem} />
          {/if}
          <PanelEditToggle editing={editingInventory} on:toggle={(event) => editingInventory = event.detail} />
        </div>
      </div>
    </div>

    {#each [
      { key: 'equipped', label: $t('inventory.equipped'), items: equippedItems },
      { key: 'stored', label: $t('inventory.stored'), items: storedItems },
    ] as group}
      <section class="inventory-group" aria-label={`${group.label} (${group.items.length})`}>
        <h3>{group.label} <span>{group.items.length}</span></h3>
        {#if group.items.length}
          <div class="inventory-items">
            {#each group.items as item (item.id)}
              {@const itemName = gameDataText('equipmentItems', item.name, 'name', $locale)}
              <div class="inventory-item-row" class:equipped={item.equipped} class:editing={editingInventory}>
                {#if editingInventory}
                  <input class="item-name" value={itemName} on:change={(e) => updateArrayItem('equipment', item.id, { name: e.currentTarget.value })} placeholder={$t('inventory.itemNamePlaceholder')} aria-label={$t('inventory.itemNamePlaceholder')} />
                  <input class="item-quantity" type="number" min="0" value={item.qty} on:change={(e) => updateArrayItem('equipment', item.id, { qty: Number(e.currentTarget.value) })} title={$t('inventory.quantityTitle')} aria-label={$t('inventory.quantityTitle')} />
                  <input class="item-weight" type="number" min="0" step="0.1" value={item.weight} on:change={(e) => updateArrayItem('equipment', item.id, { weight: Number(e.currentTarget.value) })} title={$t('inventory.weightTitle')} aria-label={$t('inventory.weightTitle')} />
                  <RemoveButton label={`${$t('common.delete')} ${itemName}`} on:click={() => removeArrayItem('equipment', item.id)} />
                  <button
                    type="button"
                    class="item-equip-toggle"
                    class:active={item.equipped}
                    aria-pressed={item.equipped}
                    on:click={() => updateArrayItem('equipment', item.id, { equipped: !item.equipped })}
                  >{item.equipped ? $t('inventory.stowAction') : $t('inventory.equipAction')}</button>
                {:else}
                  <span class="item-name item-readonly-name">{itemName}</span>
                  <span class="item-readonly-value" title={$t('inventory.quantityTitle')}>×{item.qty}</span>
                  <span class="item-readonly-value" title={$t('inventory.weightTitle')}>{nf.format(item.weight)} kg</span>
                  <span class="item-status" aria-label={item.equipped ? $t('inventory.equipped') : $t('inventory.stored')}>{item.equipped ? $t('inventory.equippedShort') : $t('inventory.storedShort')}</span>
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
  .inventory-item-row { display:grid; grid-template-columns:minmax(0, 1fr) 64px 76px 40px auto; align-items:center; gap:6px; min-width:0; padding:5px 0; border-bottom:1px dotted var(--border); }
  .inventory-item-row:not(.editing) { grid-template-columns:minmax(0, 1fr) 54px 76px 76px; }
  .inventory-item-row input { min-width:0; }
  .item-name { width:100%; }
  .item-readonly-name { min-width:0; overflow-wrap:anywhere; font-size:14px; }
  .item-readonly-value { color:var(--text-muted); font-size:13px; text-align:center; }
  .item-status { justify-self:end; padding:4px 7px; border:1px solid var(--border); border-radius:var(--radius-pill); color:var(--text-muted); font-size:10px; font-weight:700; text-align:center; }
  .inventory-item-row.equipped .item-status { border-color:color-mix(in srgb, var(--accent) 42%, var(--border)); background:color-mix(in srgb, var(--accent) 12%, var(--surface)); color:var(--accent); }
  .item-quantity, .item-weight { width:100%; }
  .item-equip-toggle { min-height:40px; padding:5px 10px; border:1px solid var(--border); border-radius:var(--radius-sm); background:var(--surface-2); color:var(--text-muted); font:600 12px var(--font-body); white-space:nowrap; cursor:pointer; }
  .item-equip-toggle:hover, .item-equip-toggle:focus-visible { border-color:var(--accent); color:var(--accent); }
  .item-equip-toggle.active { border-color:var(--accent); background:color-mix(in srgb, var(--accent) 14%, var(--surface)); color:var(--accent); }
  .inventory-item-row.equipped .item-name { border-color:color-mix(in srgb, var(--accent) 42%, var(--border)); }
  @media (max-width:600px) {
    .inventory-item-row { grid-template-columns:minmax(0, 1fr) 56px 68px 40px; gap:5px; }
    .inventory-item-row:not(.editing) { grid-template-columns:minmax(0, 1fr) 38px 58px 68px; }
    .item-equip-toggle { grid-column:1 / -1; justify-self:start; min-height:38px; }
    }
  .weight-total { font-size: 12px; color: var(--text-muted); white-space: nowrap; }
  .weight-total.over { color: var(--danger); }
  .inventory-actions-end { justify-content: flex-end; }
  .coin-cell { text-align: center; flex: 1; min-width: 70px; }
</style>

{#if showPicker}
  <ItemPicker on:add={(e) => addFromCatalog(e.detail)} on:close={() => showPicker = false} />
{/if}
