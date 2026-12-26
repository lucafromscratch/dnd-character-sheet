import { describe, expect, it } from 'vitest'
import { coinTransaction, copperValue, saleTransaction, suggestedPrice } from '../src/lib/currency.js'

const empty = { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 }

describe('incasso delle vendite', () => {
  it('moltiplica il prezzo per pezzo senza modificare il saldo di partenza', () => {
    const wallet = Object.freeze({ ...empty, gp: 1, cp: 1 })
    const sale = saleTransaction(wallet, { gp: 2, cp: 3 }, 3, 5)
    expect(sale.total).toEqual({ ...empty, gp: 6, cp: 9 })
    expect(sale.currency).toEqual({ ...empty, gp: 7, cp: 10 })
  })

  it('ripartisce il prezzo di una confezione sul numero di pezzi venduti', () => {
    const sell = n => saleTransaction(empty, { gp: 1 }, n, 40, 20).currency
    expect(sell(1)).toEqual({ ...empty, cp: 5 })
    expect(sell(10)).toEqual({ ...empty, sp: 5 })
    expect(sell(21)).toEqual({ ...empty, gp: 1, cp: 5 })
    expect(sell(40)).toEqual({ ...empty, gp: 2 })
    expect(saleTransaction(empty, { cp: 4 }, 1, 20, 20)).toEqual({ error: 'fractionalPrice' })
    expect(saleTransaction(empty, { cp: 4 }, 5, 20, 20).currency).toEqual({ ...empty, cp: 1 })
  })

  it('non accredita monete per vendite impossibili', () => {
    for (const qty of [0, -1, 1.5, 4, Infinity, NaN]) {
      expect(saleTransaction(empty, { gp: 1 }, qty, 3)).not.toHaveProperty('currency')
    }
    expect(saleTransaction(empty, { gp: 1 }, 1, 0).error).toBe('insufficientItems')
    expect(saleTransaction(empty, {}, 1, 1).error).toBe('empty')
    expect(saleTransaction(empty, { cp: -2 }, 1, 2, 2).error).toBe('invalidAmount')
  })
})

describe('monete dell’inventario', () => {
  it('incassa più tagli insieme senza cambiare quelli ricevuti', () => {
    const before = Object.freeze({ ...empty, gp: 2, cp: 3 })
    const income = { pp: 1, gp: 10, ep: 3, sp: 20, cp: 19 }
    const { currency } = coinTransaction(before, income, { receive: true })
    expect(currency).toEqual({ pp: 1, gp: 12, ep: 3, sp: 20, cp: 22 })
    expect(copperValue(currency)).toBe(2572)
  })

  it('spende 3 MR da 10 MO e restituisce 9 MA e 7 MR senza creare elettro', () => {
    const before = Object.freeze({ ...empty, gp: 10 })
    const { currency } = coinTransaction(before, { cp: 3 })
    expect(currency).toEqual({ ...empty, gp: 9, sp: 9, cp: 7 })
  })

  it('usa i tagli richiesti quando disponibili e cambia la moneta più piccola altrimenti', () => {
    const wallet = { pp: 1, gp: 1, ep: 1, sp: 10, cp: 20 }
    expect(coinTransaction(wallet, { sp: 10, cp: 20 }).currency).toEqual({ ...wallet, sp: 0, cp: 0 })
    expect(coinTransaction({ pp: 1, gp: 1, ep: 1 }, { cp: 1 }).currency)
      .toEqual({ ...empty, pp: 1, gp: 1, sp: 4, cp: 9 })
    expect(coinTransaction({ pp: 1 }, { sp: 2, cp: 5 }).currency)
      .toEqual({ ...empty, gp: 9, sp: 7, cp: 5 })
  })

  it('paga anche con monete di valore inferiore e può azzerare il saldo', () => {
    const wallet = { ep: 1, sp: 4, cp: 10 }
    expect(coinTransaction(wallet, { gp: 1 }).currency).toEqual(empty)
    expect(coinTransaction(wallet, { gp: 1, cp: 1 }).error).toBe('insufficientFunds')
  })

  it('moltiplica il prezzo concordato per il numero di confezioni', () => {
    const price = Object.freeze({ sp: 8, cp: 5 })
    const wallet = Object.freeze({ ...empty, gp: 2 })
    const { currency, total } = coinTransaction(wallet, price, { count: 2 })
    expect(total).toEqual({ ...empty, sp: 16, cp: 10 })
    expect(currency).toEqual({ ...empty, sp: 3 })
    expect(coinTransaction(wallet, price, { count: 3 })).not.toHaveProperty('currency')
  })

  it('richiede un prezzo esplicito quando il catalogo non ha un costo valido', () => {
    expect(suggestedPrice({ amount: 5, coin: 'gp' })).toEqual({ gp: 5 })
    for (const cost of [undefined, null, { coin: 'x', amount: 1 }, { coin: 'cp', amount: -1 }]) {
      expect(suggestedPrice(cost)).toBeNull()
    }
  })

  it('rifiuta importi, saldi e quantità non validi senza modificare il portafoglio', () => {
    const wallet = Object.freeze({ ...empty, gp: 2 })
    for (const n of [0, -1, 0.1, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
      expect(coinTransaction(wallet, { cp: n })).not.toHaveProperty('currency')
      expect(coinTransaction(wallet, { cp: n }, { receive: true })).not.toHaveProperty('currency')
      expect(coinTransaction(wallet, { cp: 1 }, { count: n })).not.toHaveProperty('currency')
    }
    expect(coinTransaction({ cp: -1 }, { cp: 1 }).error).toBe('invalidBalance')
    const max = Number.MAX_SAFE_INTEGER
    expect(coinTransaction({ cp: max }, { cp: 1 }, { receive: true }).error).toBe('invalidAmount')
    expect(coinTransaction(wallet, { cp: max }, { count: 2 }).error).toBe('invalidAmount')
  })
})
