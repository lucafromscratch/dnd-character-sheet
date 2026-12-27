import { describe, it, expect, vi, afterEach } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { get } from 'svelte/store'
import { customSchema, emptyCustom, makeModel, resolveCustom, saveLocalChanges, syncCustomCharacter } from '../src/lib/customContent.js'
import { fromCustomModel, personalWeaponPatch, personalCopy } from '../src/lib/sheetEntries.js'
import { defaultCharacter, normalizeCharacter } from '../src/lib/characterModel.js'
import { customWeaponFor, attackFromWeapon } from '../src/lib/characterBuilder.js'
import { getWeapon } from '../src/lib/dataAccess.js'
import { calculateCharacterArmorClass } from '../src/lib/armorClass.js'
import { customLibrary, loadCustomLibrary, replaceLibrary, writeModel } from '../src/stores/customLibrary.js'
import { readPackages, savePackages, readCustom, saveCustom, PackageConflictError } from '../src/lib/data/packageStorage.js'

const weapon = () => makeModel('weapons', { name: 'Luna', damageDice: '1d6', weight: 2, baseWeaponId: 'dagger' }, 'dagger')
function withWeapon(model) {
  const c = defaultCharacter()
  const draft = { ...customWeaponFor(c, model), gear: { weight: model.weight, qty: 3 }, notes: 'Privato' }
  return { ...c, ...personalWeaponPatch(c, draft) }
}

describe('homebrew.json', () => {
  it('accepts custom.json and always exports a homebrew manifest', () => {
    const old = { manifest: { id: 'custom', schemaVersion: 1 }, data: { weapons: [weapon()] } }
    const library = customSchema.parse(old)
    expect(library.manifest).toEqual({ id: 'homebrew', schemaVersion: 1 })
    expect(emptyCustom().manifest).toEqual(library.manifest)
    expect(library.data.weapons).toEqual(old.data.weapons)
    expect(customSchema.parse(library)).toEqual(library)
  })

  afterEach(() => vi.unstubAllGlobals())

  it('updates two characters and both ends of a weapon link without sharing local edits', () => {
    const library = emptyCustom()
    const model = weapon()
    library.data.weapons.push(model)
    const a = withWeapon(model)
    const b = withWeapon(model)
    expect(a.attacks[0].id).not.toBe(b.attacks[0].id)
    const original = a.attacks[0]
    const item = a.equipment[0]
    item.equipped = true
    const saved = saveLocalChanges(original, {
      ...original, name: 'Luna rossa', extraBonus: 4, proficient: true, ability: 'wis', notes: 'Solo A',
      gear: { weight: 2, qty: 3 },
    }, library)
    const edited = { ...a, ...personalWeaponPatch(a, saved) }
    expect(saved.customOverrides.sort()).toEqual(['extraBonus', 'name'])
    expect(model).toEqual(weapon())
    Object.assign(model, { name: 'Sole', damageDice: '2d12', weight: 5, extraBonus: 2 })
    const reopened = normalizeCharacter(JSON.parse(JSON.stringify(edited)))
    const first = syncCustomCharacter(reopened, library)
    const second = syncCustomCharacter(b, library)
    expect(first.attacks[0]).toMatchObject({
      damageDice: '2d12', extraBonus: 4, name: 'Luna rossa', equipmentId: item.id, ability: 'wis', proficient: true,
    })
    expect(first.equipment[0]).toMatchObject({ name: 'Luna rossa', weight: 5, equipped: true, qty: 3, notes: 'Solo A' })
    expect(second.attacks[0]).toMatchObject({ name: 'Sole', damageDice: '2d12', extraBonus: 2, notes: 'Privato' })
    expect(second.equipment[0]).toMatchObject({ name: 'Sole', weight: 5, equipped: false, qty: 3 })
    expect(resolveCustom(first.attacks[0], library, true)).toMatchObject({
      name: 'Sole', extraBonus: 2, ability: 'wis', notes: 'Solo A', customOverrides: [],
    })
    expect(syncCustomCharacter(first, library)).toEqual(first)
  })

  it('preserves a portable snapshot, offline edits and the link when the definition is restored', () => {
    const model = weapon()
    const c = withWeapon(model)
    const missing = syncCustomCharacter(c, emptyCustom())
    expect(missing).toEqual(c)
    const entry = missing.attacks[0]
    missing.attacks[0] = saveLocalChanges(entry, { ...entry, damageDice: '1d10' }, emptyCustom())
    const library = emptyCustom()
    library.data.weapons.push({ ...model, name: 'Altro', damageDice: '1d8' })
    expect(syncCustomCharacter(missing, library).attacks[0]).toMatchObject({ name: 'Altro', damageDice: '1d10' })
    const plain = { ...entry, customRef: undefined }
    expect(resolveCustom(plain, library)).toEqual(plain)
  })

  it('keeps official weapons immutable and never exports character state or notes', () => {
    const dagger = getWeapon('dagger')
    const original = structuredClone(dagger)
    const variant = personalCopy('attack', attackFromWeapon(dagger, { str: 10, dex: 16 }, true), 'Mia lama')
    const model = makeModel('weapons', { ...variant, notes: 'Segreto', gear: { qty: 2, weight: 1.5 } })
    expect(model).toMatchObject({ name: 'Mia lama', weight: 1.5, baseWeaponId: 'dagger' })
    for (const key of ['notes', 'ability', 'proficient', 'qty', 'equipped', 'equipmentId', 'weaponId']) {
      expect(model).not.toHaveProperty(key)
    }
    const mage = defaultCharacter()
    mage.abilities.dex = 16
    expect(customWeaponFor(mage, model)).toMatchObject({ ability: 'dex', proficient: false })
    expect(getWeapon('dagger')).toEqual(original)
  })

  it('updates armor, prepared spells, personal traits and feats without applying grants twice', () => {
    const c = defaultCharacter()
    const library = emptyCustom()
    const armor = makeModel('items', { name: 'Scudo', armor: { category: 'shields', ac: { bonus: 2 } } })
    const spell = makeModel('spells', { name: 'Vento', level: 2 })
    const trait = makeModel('traits', { name: 'Voce' })
    const feat = makeModel('feats', { name: 'Dono', benefits: { skills: ['arcana'] } })
    c.equipment.push({ ...fromCustomModel('items', armor), equipped: true })
    c.spellcasting.spells.push({ ...fromCustomModel('spells', spell), prepared: true })
    c.features.push(fromCustomModel('traits', trait), fromCustomModel('feats', feat))
    library.data.items.push({ ...armor, armor: { category: 'shields', ac: { bonus: 4 } } })
    library.data.spells.push({ ...spell, description: 'Nuovo testo' })
    library.data.traits.push({ ...trait, name: 'Voce nuova' })
    library.data.feats.push({ ...feat, benefits: { ...feat.benefits, languages: ['Comune'] } })
    const next = syncCustomCharacter(c, library)
    expect(calculateCharacterArmorClass(next)).toBe(10)
    expect(calculateCharacterArmorClass({ ...next, armorProficiencies: ['shields'] })).toBe(14)
    expect(next.spellcasting.spells[0]).toMatchObject({ prepared: true, description: 'Nuovo testo' })
    expect(next.features[0].name).toBe('Voce nuova')
    expect(next.features[1].benefits.languages).toEqual(['Comune'])
    expect(next.features[1].customFeat).toBe(true)
    expect(next.skillProfSources).toEqual({})
  })

  it('isolates custom storage and rejects duplicate, malformed and stale imports atomically', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory())
    await savePackages(0, [{ manifest: { id: 'demo' } }])
    const original = await readPackages()
    await loadCustomLibrary()
    const model = weapon()
    await writeModel('weapons', model)
    const valid = get(customLibrary)
    expect(customSchema.parse(JSON.parse(JSON.stringify(valid)))).toEqual(valid)
    expect(normalizeCharacter(valid)).toBeNull()
    await expect(replaceLibrary({ ...valid, data: { weapons: [model, model] } })).rejects.toThrow(/duplicato/)
    await expect(replaceLibrary({ ...valid, data: { weapons: [{ ...model, notes: 'A' }] } })).rejects.toThrow()
    await expect(replaceLibrary({ ...valid, data: { spells: [model] } })).rejects.toThrow()
    await expect(saveCustom(0, emptyCustom())).rejects.toBeInstanceOf(PackageConflictError)
    expect((await readCustom()).library).toEqual(valid)
    await writeModel('weapons', model, true)
    expect((await readCustom()).library).toEqual(emptyCustom())
    expect(await readPackages()).toEqual(original)
  })
})
