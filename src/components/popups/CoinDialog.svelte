<script>
  import { createEventDispatcher } from 'svelte'
  import { character } from '../../stores/character.js'
  import { t, format, locale } from '../../i18n/index.js'
  import { coinKeys, coinTransaction, saleTransaction, suggestedPrice } from '../../lib/currency.js'
  import { findItem } from '../../lib/dataAccess.js'
  import Choice from '../ui/Choice.svelte'
  import CoinFields from '../ui/CoinFields.svelte'
  import Modal from '../ui/Modal.svelte'

  export let action
  const original = $character
  const currency = original.currency
  export let item = null

  const dispatch = createEventDispatcher()
  const selling = action === 'sell'
  const record = selling ? findItem(item.ref) ?? item : item
  const listed = suggestedPrice(record?.cost)
  const bundle = record?.bundle ?? 1
  const buyingBundle = !selling && bundle > 1
  let priceMode = listed ? 'listed' : 'custom'
  let amount = {}
  let count = 1

  $: available = item?.qty ?? 1
  $: qty = buyingBundle ? count * bundle : count
  $: price = priceMode === 'listed' ? listed : amount
  $: preview = selling
    ? saleTransaction(currency, price, qty, available, priceMode === 'listed' ? bundle : 1)
    : Number.isSafeInteger(qty) && qty > 0
      ? coinTransaction(currency, price, { receive: action === 'receive', count })
      : { error: 'invalidQuantity' }

  function coinsText(coins) {
    return coinKeys.filter(key => coins[key] > 0)
      .map(key => coins[key].toLocaleString($locale) + ' ' + $t('inventory.coin.' + key)).join(' · ')
      || '0 ' + $t('inventory.coin.gp')
  }

  function confirm() {
    if (preview.currency) dispatch('confirm', { currency: preview.currency, qty, original })
  }
</script>

<Modal stale={original !== $character} title={$t('inventory.' + action + 'Title')} overlayLevel={1100} on:close>
  <form on:submit|preventDefault={confirm}>
    {#if item}
      <div class="product">
        <div>
          <strong>{item.name || $t('common.unnamed')}{#if !selling && qty > 1 && preview.error !== 'invalidQuantity'}{' ×' + qty}{/if}</strong>
          {#if selling}<p>{format($t('inventory.inStock'), { n: available })}</p>{/if}
        </div>
        <div class="quantity">
          <label>
            {buyingBundle ? format($t('inventory.bundles'), { n: bundle }) : $t('inventory.quantityTitle')}
            <input type="number" min="1" max={selling ? available : undefined} step="1" inputmode="numeric" required bind:value={count} />
          </label>
          {#if selling && available > 1}
            <button type="button" class="btn" on:click={() => count = available}>{$t('inventory.all')}</button>
          {/if}
        </div>
      </div>
      {#if listed}
        <Choice compact label={$t('inventory.price')} value={priceMode}
          options={[
            { value: 'listed', label: $t(selling ? 'inventory.standardPrice' : 'inventory.listPrice'),
              detail: selling && bundle > 1 ? format($t('inventory.priceFor'), { price: coinsText(listed), n: bundle }) : coinsText(listed) },
            { value: 'custom', label: $t('inventory.customPrice') },
          ]} on:change={e => priceMode = e.detail} />
      {:else}
        <p>{$t('inventory.noPrice')}</p>
      {/if}
    {/if}

    {#if priceMode === 'custom'}
      <fieldset>
        <legend>{item ? $t(buyingBundle ? 'inventory.bundlePrice' : 'inventory.unitPrice') : $t('inventory.amount')}</legend>
        <CoinFields draft coins={amount} on:input={e => amount = e.detail} />
      </fieldset>
    {/if}

    <div class="summary" aria-live="polite">
      {#if selling && Number.isSafeInteger(qty) && qty > 0 && qty <= available}
        <div><span>{$t('inventory.remaining')}</span><strong>{available - qty}</strong></div>
      {/if}
      {#if preview.error !== 'invalidBalance'}
        <div><span>{$t('inventory.balance')}</span><strong>{coinsText(currency)}</strong></div>
      {/if}
      {#if item}
        <div><span>{$t(selling ? 'inventory.proceeds' : 'inventory.toPay')}</span><strong>{preview.total ? coinsText(preview.total) : '—'}</strong></div>
      {/if}
      {#if preview.error && preview.error !== 'empty'}
        <p class="error">{$t('inventory.' + preview.error)}</p>
      {:else}
        <div class="after"><span>{$t('inventory.after')}</span><strong>{preview.currency ? coinsText(preview.currency) : '—'}</strong></div>
      {/if}
    </div>
    <div class="actions">
      <button type="button" class="btn" on:click={() => dispatch('close')}>{$t('common.cancel')}</button>
      <button type="submit" class="btn btn-accent" disabled={!preview.currency}>{$t('inventory.' + action)}</button>
    </div>
  </form>
</Modal>

<style>
  form { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }
  p, label, .summary { font-size: 13px; color: var(--text-muted); margin: 0; }
  .product, .summary div { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
  .product strong { font: 700 20px/1.2 var(--font-title); }
  .product p { margin-top: 4px; }
  .quantity { display: flex; align-items: flex-end; gap: 6px; flex: none; }
  .quantity .btn { padding-inline: 10px; }
  .quantity:has(button) input { width: 76px; }
  label { display: grid; gap: 4px; flex: none; }
  input { width: 100px; text-align: center; justify-self: end; }
  fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
  legend { margin-bottom: 12px; padding: 0; font-size: 14px; font-weight: 600; }
  .summary { display: grid; gap: 8px; padding: 12px; border-radius: var(--radius); background: var(--surface-2); }
  .summary span { flex: none; }
  .summary strong { text-align: right; color: var(--text); font-variant-numeric: tabular-nums; }
  .summary .after, .error { border-top: 1px solid var(--border); padding-top: 8px; font-weight: 600; }
  .after, .after strong { color: var(--ink); }
  .error { color: var(--danger); }
  .actions { display: grid; grid-template-columns: 1fr 1.5fr; gap: 8px; }
  .btn:disabled { opacity: .5; cursor: default; }
</style>
