import { describe, it, expect } from 'vitest'
import { get } from 'svelte/store'
import { t } from '../src/i18n/index.js'
import { SPELLS, getWeapon, findItem } from '../src/lib/dataAccess.js'
import { createDraft, autofillDraft, buildCharacter, attackFromWeapon } from '../src/lib/characterBuilder.js'
import { normalizeCharacter, defaultCharacter } from '../src/lib/characterModel.js'
import { inspectCharacterCatalog } from '../src/lib/characterCatalog.js'
import { levelUpDraft, applyLevelUp, hpGain } from '../src/lib/levelUp.js'
import { calculateCharacterArmorClass } from '../src/lib/armorClass.js'
import { getCharacterResourcePools } from '../src/lib/resources.js'
import { attackDetails, attackMastery, attackWeapon, propertyEntries } from '../src/lib/attackDetails.js'
import { manualCatalog, manualPage } from '../src/components/ui/manual.js'
import { featureGroups } from '../src/lib/sheetFeatures.js'
import { personalCopy, personalWeaponPatch, itemReference, removeEquipmentPatch } from '../src/lib/sheetEntries.js'

const tr = get(t)
const { index } = manualCatalog(tr)
const lineage = 'elf__elven_lineage'
function makeElf(id = 'drow', level = 1) {
  const draft = autofillDraft({
    ...createDraft(), classId: 'wizard', level, backgroundId: 'soldier', speciesId: 'elf',
    speciesChoices: { [lineage]: id }, speciesSpellcastingAbility: 'wis',
  }, SPELLS)
  return normalizeCharacter(buildCharacter(draft, SPELLS))
}
const view = character => featureGroups(character, index, tr).flatMap(group => group.items)

describe('vendita dallo zaino', () => {
  it('riduce solo la voce scelta e verifica le scorte alla conferma', () => {
    const kit = { id: 'a', ref: 'healers_kit', qty: 3, equipped: true, kitUsesSpent: 4, notes: 'Mio' }
    const other = { ...kit, id: 'b' }
    const c = { ...defaultCharacter(), equipment: [kit, other] }
    expect(removeEquipmentPatch(c, 'a', 2).equipment).toEqual([{ ...kit, qty: 1 }, other])
    expect(removeEquipmentPatch(c, 'a', 3).equipment).toEqual([other])
    expect(kit.qty).toBe(3)
    for (const qty of [0, -1, 0.5, 4, NaN]) expect(removeEquipmentPatch(c, 'a', qty)).toBeNull()
    expect(removeEquipmentPatch(c, 'missing', 1)).toBeNull()
  })

  it('non scollega gli attacchi indipendenti vendendo una voce importata senza ID', () => {
    const c = { ...defaultCharacter(), equipment: [{ name: 'Candela' }], attacks: [{ id: 'a', name: 'Morso' }] }
    expect(removeEquipmentPatch(c, undefined, 1)).toEqual({ equipment: [], attacks: c.attacks })
  })

  it('libera solo le mani necessarie e conserva il profilo di attacco', () => {
    const key = 'equipment/held'
    const c = { ...defaultCharacter(), hands: { right: key, left: key },
      equipment: [{ id: 'held', ref: 'dagger', qty: 2, equipped: true }],
      attacks: [{ id: 'attack', weaponId: 'dagger' }] }
    const partial = { ...c, ...removeEquipmentPatch(c, 'held', 1) }
    expect(partial.hands).toEqual({ right: key, left: null })
    expect(partial.attacks).toEqual(c.attacks)
    const last = removeEquipmentPatch(partial, 'held', 1)
    expect(last.hands).toEqual({ right: null, left: null })
    expect(last.equipment).toEqual([])
    expect(last.attacks).toEqual([{ ...c.attacks[0], equipped: false }])
    expect(c.hands).toEqual({ right: key, left: key })
  })

  it('scollega una variante personale solo quando vende l’ultimo pezzo', () => {
    const c = { ...defaultCharacter(), equipment: [{ id: 'custom-item', custom: true, qty: 2 }],
      attacks: [{ id: 'attack', custom: true, equipmentId: 'custom-item' }] }
    expect(removeEquipmentPatch(c, 'custom-item', 1)).not.toHaveProperty('attacks')
    expect(removeEquipmentPatch(c, 'custom-item', 2).attacks)
      .toEqual([{ id: 'attack', custom: true, equipped: false }])
    expect(removeEquipmentPatch(c, 'custom-item').attacks).toEqual([{ id: 'attack', custom: true }])
  })
})

describe('scheda e manuale', () => {
  it('conserva il lignaggio nel salvataggio e indirizza ogni voce al suo contesto', () => {
    const sheet = normalizeCharacter(JSON.parse(JSON.stringify(makeElf())))
    const items = view(sheet)
    const byId = id => items.find(row => row.feature.id === id)
    expect(byId('elf__keen_senses').title).toBe('Sensi acuti')
    expect(byId('elf__keen_senses').description).toBe('Hai competenza in Intuizione.')
    expect(byId('darkvision').summary).toContain('36 m')
    expect(manualPage(index, byId('darkvision').reference)).toMatchObject({
      key: 'species:elf', choices: { [lineage]: 'drow' }, anchor: 'darkvision',
    })
    expect(byId(lineage).grants.map(grant => grant.spell)).toEqual(['dancing_lights', 'faerie_fire', 'darkness'])
    expect(manualPage(index, byId('arcane_recovery').reference)).toMatchObject({
      key: 'class:wizard', anchor: 'level-1', feature: 'arcane_recovery',
    })
    expect(byId('savage_attacker').reference).toEqual({ type: 'feat', id: 'savage_attacker' })
  })

  it('mostra il trucchetto scelto e conserva le scelte di un elfo alto', () => {
    const c = makeElf('high_elf')
    const row = view(c).find(item => item.feature.id === lineage)
    expect(row.grants[0].spell).toBe(c.speciesSpellChoices[lineage])
    expect(index.has('spell:' + row.grants[0].spell)).toBe(true)
  })

  it('calcola il recupero del guerriero e mantiene i collegamenti a stile e sottoclasse', () => {
    const draft = autofillDraft({
      ...createDraft(), classId: 'fighter', level: 3, speciesId: 'dwarf', backgroundId: 'soldier',
    }, SPELLS)
    const items = view(normalizeCharacter(buildCharacter(draft, SPELLS)))
    expect(items.find(row => row.feature.id === 'second_wind').summary).toContain('1d10 + 3')
    const style = items.find(row => row.feature.id === 'fighting_style').choices[0]
    expect(manualPage(index, style.reference)).toMatchObject({ key: 'feat:' + style.id })
    const subclass = items.find(row => row.feature.source.startsWith('subclass:'))
    expect(manualPage(index, subclass.reference)).toMatchObject({ key: subclass.feature.source, anchor: 'level-3' })
  })

  it('concede una sola volta gli incantesimi dei livelli 3 e 5 anche salendo dalla scheda', () => {
    let c = makeElf()
    for (let level = 2; level <= 5; level++) {
      const draft = autofillDraft(levelUpDraft(c, 'wizard'), SPELLS)
      c = { ...c, ...applyLevelUp(c, draft, hpGain(c, 'wizard')) }
      for (const [id, threshold] of [['faerie_fire', 3], ['darkness', 5]]) {
        const spells = c.spellcasting.spells.filter(spell => spell.catalogId === id)
        expect(spells).toHaveLength(level >= threshold ? 1 : 0)
        if (spells.length) expect(spells[0]).toMatchObject({ ability: 'wis', source: 'species:elf' })
      }
    }
  })

  it('risolve riferimenti di equipaggiamento e proprietà senza usare il nome', () => {
    const weapon = getWeapon('handaxe')
    const item = { name: 'Asce', ref: weapon.id }
    expect(itemReference(item)).toEqual({ type: 'weapon', id: weapon.id })
    expect(itemReference({ name: weapon.name })).toBeNull()
    const properties = propertyEntries(attackFromWeapon(weapon, { str: 10, dex: 10 }, true), {
      unit: 'm', t: tr, format: s => s,
    })
    for (const property of properties) expect(manualPage(index, property.reference)).toBeTruthy()
  })

  it('mantiene le due gittate separate dalle note personali in entrambe le unità', () => {
    const attack = attackFromWeapon(getWeapon('dagger'), { str: 10, dex: 10 }, true)
    expect(attack.notes).toBe('')
    attack.notes = 'Regalo di famiglia'
    expect(attackDetails(attack, 'm')).toMatchObject({ range: '6/18 m', notes: attack.notes })
    expect(attackDetails(attack, 'ft')).toMatchObject({ range: '20/60 ft', notes: attack.notes })
  })
})

describe('copie personalizzate', () => {
  it('non eredita preparazione e concessioni degli incantesimi di catalogo', () => {
    const original = makeElf('drow', 3).spellcasting.spells.find(spell => spell.catalogId === 'faerie_fire')
    const copy = personalCopy('spell', original, 'Luce')
    expect(copy).toMatchObject({ name: 'Luce', prepared: false, custom: true, description: original.description })
    expect(copy.id).not.toBe(original.id)
    for (const key of ['catalogId', 'source', 'known', 'spellList']) expect(copy).not.toHaveProperty(key)
  })

  it('non duplica il pool di una capacità e non inventa un collegamento al manuale', () => {
    const c = makeElf()
    const original = c.features.find(feature => feature.id === 'arcane_recovery')
    const copy = personalCopy('feature', original, original.name)
    c.features.push(copy)
    expect(view(c).find(item => item.feature === copy)).toMatchObject({ reference: null, official: false })
    expect(getCharacterResourcePools(c).filter(pool => pool.id === original.id)).toHaveLength(1)
    expect(inspectCharacterCatalog(c).missing).toEqual([])
  })

  it('mantiene la maestria vincolata all’arma di base anche cambiando nome', () => {
    const weapon = getWeapon('handaxe')
    const attack = attackFromWeapon(weapon, { str: 10, dex: 10 }, true)
    const copy = personalCopy('attack', attack, weapon.name)
    expect(attackWeapon(copy)).toBeNull()
    expect(attackMastery(copy, {}).active).toBe(false)
    copy.name = 'Ascia dei ghiacci'
    expect(attackMastery(copy, { weaponMasteries: [weapon.id] }).active).toBe(true)
    expect(attack.name).toBe(weapon.name)
  })

  it('aggiorna solo la coppia attacco e oggetto collegati', () => {
    const c = defaultCharacter()
    const attack = attackFromWeapon(getWeapon('handaxe'), c.abilities, true)
    c.attacks = [attack]
    const copy = personalCopy('attack', attack, 'Ascia dei ghiacci')
    const gear = { weight: 2, qty: 1 }
    const created = personalWeaponPatch(c, { ...copy, gear })
    expect(created.attacks[1].equipmentId).toBe(created.equipment[0].id)
    const next = personalWeaponPatch({ ...c, ...created }, { ...created.attacks[1], gear, name: 'Ascia rossa' })
    expect(next.attacks).toHaveLength(2)
    expect(next.equipment).toHaveLength(1)
    expect(next.equipment[0].name).toBe('Ascia rossa')
    expect(next.attacks[0]).toEqual(attack)
    expect(created.equipment[0].name).toBe('Ascia dei ghiacci')
    expect(() => personalWeaponPatch(c, attack)).toThrow()
  })

  it('calcola la CA della copia senza modificare il catalogo o equipaggiare subito la variante', () => {
    const original = findItem('padded_armor')
    const before = original.ac.base
    const copy = personalCopy('item', { ref: original.id, equipped: true }, 'Imbottita +1')
    copy.armor.ac.base++
    expect(copy.equipped).toBe(false)
    expect(original.ac.base).toBe(before)
    expect(calculateCharacterArmorClass({ ...defaultCharacter(), equipment: [{ ...copy, equipped: true }] })).toBe(before + 1)
  })
})
