<script>
  import { createEventDispatcher } from 'svelte'
  import { coinKeys, copperValue } from '../../lib/currency.js'
  import { t } from '../../i18n/index.js'

  export let coins
  export let draft = false
  const dispatch = createEventDispatcher()

  function read(key, input) {
    const empty = !input.validity.badInput && input.value === ''
    const value = empty ? undefined : input.valueAsNumber
    if (draft) return dispatch('input', { ...coins, [key]: value })

    const next = { ...coins, [key]: value ?? 0 }
    if (copperValue({ [key]: value }) == null || (copperValue(coins) != null && copperValue(next) == null)) {
      input.value = coins[key]
      return
    }
    input.value = next[key]
    dispatch('change', next)
  }
</script>

<div class="coins">
  {#each coinKeys as key}
    {@const name = $t('inventory.coinName.' + key)}
    <label class="coin-cell" title={name}>
      <span class="field-label" data-coin={key}>{$t('inventory.coin.' + key)}</span>
      <input class="fill center" type="number" inputmode="numeric" min="0" step="1" placeholder="0" title={name}
        value={coins[key]} on:input={e => draft && read(key, e.target)} on:change={e => !draft && read(key, e.target)} />
    </label>
  {/each}
</div>

<style>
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
  input { min-width: 0; padding-inline: 1px; appearance: textfield; }
  input::-webkit-inner-spin-button { appearance: none; }
</style>
