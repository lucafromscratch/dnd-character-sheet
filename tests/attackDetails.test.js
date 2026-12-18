import { describe, it, expect } from 'vitest'
import { WEAPONS } from '../src/lib/dataAccess.js'
import { attackIcon, attackWeapon, attackProperties, attackMastery, propertyEntries } from '../src/lib/attackDetails.js'
import { attackFromWeapon } from '../src/lib/characterBuilder.js'

const scores = { str: 14, dex: 14, con: 12, int: 10, wis: 10, cha: 10 }
const ascia = WEAPONS.find((w) => w.id === 'handaxe')

describe('attackDetails', () => {
  it('sceglie il simbolo per le armi del catalogo, le copie e le armi personali', () => {
    expect(attackIcon({ name: ascia.name })).toBe('axe')
    expect(attackIcon({ weaponId: 'longbow' })).toBe('bow')
    expect(attackIcon({ custom: true, baseWeaponId: 'light_crossbow' })).toBe('crossbow')
    expect(attackIcon({ custom: true, name: 'Lama delle stelle' })).toBe('sword')
  })
  it('un attacco creato dal catalogo ricorda l\'arma', () => {
    const atk = attackFromWeapon(ascia, scores, true)
    expect(atk.weaponId).toBe('handaxe')
    expect(attackWeapon(atk).id).toBe('handaxe')
  })
  it('riconosce per nome gli attacchi salvati prima dell\'id', () => {
    const { weaponId, ...old } = attackFromWeapon(ascia, scores, true)
    expect(attackWeapon(old).id).toBe('handaxe')
    expect(attackWeapon({ name: 'Attacco speciale' })).toBeNull()
  })
  it('separa le proprietà senza spezzare i dettagli tra parentesi', () => {
    const atk = attackFromWeapon(ascia, scores, true)
    expect(attackProperties(atk)).toEqual(['Lancio (gittata 6/18)', 'Leggera'])
    expect(attackProperties({ properties: 'A (x, y), B' })).toEqual(['A (x, y)', 'B'])
    expect(attackProperties({})).toEqual([])
  })
  it('la maestria è attiva solo se il personaggio l\'ha scelta per quell\'arma', () => {
    const atk = attackFromWeapon(ascia, scores, true)
    expect(attackMastery(atk, { weaponMasteries: [] })).toMatchObject({ id: 'vex', name: 'Vessazione', active: false })
    expect(attackMastery(atk, { weaponMasteries: ['handaxe'] }).active).toBe(true)
  })
  it('negli attacchi personalizzati vale la maestria impostata dall\'utente', () => {
    expect(attackMastery({ name: 'Mazza di famiglia', mastery: 'nick' }, { weaponMasteries: [] }).active).toBe(true)
    expect(attackMastery({ name: 'Mazza di famiglia' }, { weaponMasteries: [] })).toBeNull()
  })

  describe('propertyEntries', () => {
    const LABELS = { 'attacks.rangeDetail': 'Gittata normale {normal}, gittata lunga {long}', 'attacks.versatileDetail': 'Danni a due mani: {damage}' }
    const t = (k) => LABELS[k] ?? k
    const format = (str, v) => str.replace(/\{(\w+)\}/g, (_, k) => v[k])
    const ctx = (unit) => ({ unit, t, format })

    it('dà a ogni proprietà del catalogo titolo e descrizione consultabili', () => {
      const entries = propertyEntries(attackFromWeapon(ascia, scores, true), ctx('m'))
      expect(entries.map((e) => e.label)).toEqual(['Lancio', 'Leggera'])
      expect(entries.every((e) => e.title && e.text.length > 20)).toBe(true)
    })
    it('mostra le gittate nell\'unità scelta', () => {
      const [lancio] = propertyEntries(attackFromWeapon(ascia, scores, true), ctx('m'))
      expect(lancio.detail).toBe('Gittata normale 6 m, gittata lunga 18 m')
      expect(propertyEntries(attackFromWeapon(ascia, scores, true), ctx('ft'))[0].detail).toBe('Gittata normale 20 ft, gittata lunga 60 ft')
    })
    it('tiene nell\'etichetta i danni a due mani e abbina "Due mani" a "A due mani"', () => {
      const [v] = propertyEntries({ properties: 'Versatile (1d8)' }, ctx('m'))
      expect(v.label).toBe('Versatile (1d8)')
      expect(v.detail).toBe('Danni a due mani: 1d8')
      const [d] = propertyEntries({ properties: 'Due mani' }, ctx('m'))
      expect(d.title).toBe('A due mani')
    })
    it('lascia come semplici etichette le proprietà non riconosciute', () => {
      expect(propertyEntries({ properties: 'Incantata' }, ctx('m'))).toEqual([{ key: 'Incantata', label: 'Incantata' }])
    })
  })
})
