<script>
  import { createEventDispatcher } from 'svelte'
  import { t, format, locale } from '../../i18n/index.js'
  import { coinKeys, coinTransaction, suggestedPrice } from '../../lib/currency.js'
  import Choice from '../ui/Choice.svelte'
  import CoinFields from '../ui/CoinFields.svelte'
  import Modal from '../ui/Modal.svelte'

  export let action
  export let currency
  export let item = null

  const dispatch = createEventDispatcher()
  const listed = suggestedPrice(item?.cost)
  const bundle = item?.bundle ?? 1
  let priceMode = listed ? 'listed' : 'custom'
  let amount = {}
  let count = 1

  $: qty = count * bundle
  $: preview = Number.isSafeInteger(qty) && qty > 0
    ? coinTransaction(currency, priceMode === 'listed' ? listed : amount, { receive: action === 'receive', count })
    : { error: 'invalidQuantity' }

  function coinsText(coins) {
    return coinKeys.filter(key => coins[key] > 0)
      .map(key => coins[key].toLocaleString($locale) + ' ' + $t('inventory.coin.' + key)).join(' · ')
      || '0 ' + $t('inventory.coin.gp')
  }

  function confirm() {
    if (preview.currency) dispatch('confirm', { currency: preview.currency, qty })
  }
</script>

<Modal title={$t('inventory.' + action + 'Title')} overlayLevel={1100} on:close>
  <form on:submit|preventDefault={confirm}>
    {#if item}
      <div class="product">
        <strong>{item.name}{#if qty > 1 && preview.error !== 'invalidQuantity'}{' ×' + qty}{/if}</strong>
        <label>
          {bundle > 1 ? format($t('inventory.bundles'), { n: bundle }) : $t('inventory.quantityTitle')}
          <input type="number" min="1" step="1" inputmode="numeric" required bind:value={count} />
        </label>
      </div>
      {#if listed}
        <Choice compact label={$t('inventory.price')} value={priceMode}
          options={[
            { value: 'listed', label: $t('inventory.listPrice'), detail: coinsText(listed) },
            { value: 'custom', label: $t('inventory.customPrice') },
          ]} on:change={e => priceMode = e.detail} />
      {:else}
        <p>{$t('inventory.noPrice')}</p>
      {/if}
    {/if}

    {#if priceMode === 'custom'}
      <fieldset>
        <legend>{item ? $t(bundle > 1 ? 'inventory.bundlePrice' : 'inventory.unitPrice') : $t('inventory.amount')}</legend>
        <CoinFields draft coins={amount} on:input={e => amount = e.detail} />
      </fieldset>
    {/if}

    <div class="summary" aria-live="polite">
      {#if preview.error !== 'invalidBalance'}
        <div><span>{$t('inventory.balance')}</span><strong>{coinsText(currency)}</strong></div>
      {/if}
      {#if item}
        <div><span>{$t('inventory.toPay')}</span><strong>{preview.total ? coinsText(preview.total) : '—'}</strong></div>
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
  .product > strong { font: 700 20px/1.2 var(--font-title); }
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
