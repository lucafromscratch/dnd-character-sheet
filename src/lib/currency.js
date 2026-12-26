// All calculations are in whole copper pieces, including prices per bundle.
const values = { pp: 1000, gp: 100, ep: 50, sp: 10, cp: 1 }
export const coinKeys = Object.keys(values)

export function copperValue(coins) {
  let total = 0
  for (const key of coinKeys) {
    const n = coins[key] ?? 0
    if (!Number.isSafeInteger(n) || n < 0) return null
    total += n * values[key]
  }
  return Number.isSafeInteger(total) ? total : null
}

export function suggestedPrice(cost) {
  if (!cost || !coinKeys.includes(cost.coin)) return null
  const price = { [cost.coin]: cost.amount }
  return copperValue(price) ? price : null
}

// Ordinary change and partial bundles use gold, silver and copper.
function makeChange(value) {
  const coins = {}
  for (const key of ['gp', 'sp', 'cp']) {
    coins[key] = Math.floor(value / values[key])
    value %= values[key]
  }
  return coins
}

function pay(wallet, price, remaining) {
  // Use the requested denominations first, then pay the shortfall with
  // the largest available coins that fit without needing change.
  for (const key of coinKeys) {
    const used = Math.min(wallet[key], price[key])
    wallet[key] -= used
    remaining -= used * values[key]
  }
  for (const key of coinKeys) {
    const used = Math.min(wallet[key], Math.floor(remaining / values[key]))
    wallet[key] -= used
    remaining -= used * values[key]
  }
  if (!remaining) return

  // The balance was checked before payment. Break the smallest remaining
  // coin and return ordinary change without introducing electrum.
  const larger = coinKeys.findLast(key => wallet[key] > 0)
  wallet[larger]--
  const change = makeChange(values[larger] - remaining)
  for (const key of Object.keys(change)) wallet[key] += change[key]
}

// Preview and confirmation use the same result. Never mutate the saved wallet.
export function coinTransaction(currency, amount, { receive = false, count = 1 } = {}) {
  const balance = copperValue(currency)
  if (balance == null) return { error: 'invalidBalance' }
  const unit = copperValue(amount)
  if (!Number.isSafeInteger(count) || count < 1) return { error: 'invalidQuantity' }
  if (unit == null || !Number.isSafeInteger(unit * count)) return { error: 'invalidAmount' }
  if (!unit) return { error: 'empty' }

  const total = {}
  const wallet = { ...currency }
  for (const key of coinKeys) {
    total[key] = (amount[key] ?? 0) * count
    wallet[key] ??= 0
  }
  const value = unit * count
  if (receive) {
    if (!Number.isSafeInteger(balance + value)) return { error: 'invalidAmount' }
    for (const key of coinKeys) wallet[key] += total[key]
  } else {
    if (value > balance) return { error: 'insufficientFunds', total }
    pay(wallet, total, value)
  }
  return { currency: wallet, total }
}

// Inventory stores individual pieces. A catalog price may cover an entire
// bundle, while negotiated prices always refer to one piece.
export function saleTransaction(currency, price, qty, available, bundle = 1) {
  if (!Number.isSafeInteger(qty) || qty < 1) return { error: 'invalidQuantity' }
  if (!Number.isSafeInteger(available) || qty > available) return { error: 'insufficientItems' }
  if (!Number.isSafeInteger(bundle) || bundle < 1) return { error: 'invalidQuantity' }
  if (qty % bundle === 0) return coinTransaction(currency, price, { receive: true, count: qty / bundle })

  const value = copperValue(price)
  if (value == null || !Number.isSafeInteger(value * qty)) return { error: 'invalidAmount' }
  if ((value * qty) % bundle) return { error: 'fractionalPrice' }
  return coinTransaction(currency, makeChange(value * qty / bundle), { receive: true })
}
