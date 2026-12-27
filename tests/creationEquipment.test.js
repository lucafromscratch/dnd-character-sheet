import { afterEach, describe, expect, it, vi } from 'vitest'
import * as data from '../src/lib/dataAccess.js'
import { createDraft } from '../src/lib/characterBuilder.js'
import { defaultCharacter } from '../src/lib/characterModel.js'
import { buildEquipment } from '../src/lib/creationEquipment.js'

afterEach(() => vi.restoreAllMocks())

function equipment(classId, refs, dex = 16) {
  const cls = data.getClass(classId)
  const items = refs.map(ref => ({ name: ref, ref, quantity: 1 }))
  vi.spyOn(data, 'getClass').mockReturnValue({ ...cls, startingEquipment: [{ id: 'a', gold: 12, items }] })
  const styles = classId === 'fighter' ? { fighting_style: 'defense' } : {}
  const draft = { ...createDraft(), classId, styles }
  return buildEquipment(draft, { ...defaultCharacter().abilities, dex }, [])
}

describe('equipaggiamento iniziale', () => {
  it('sceglie la CA più alta tra più armature e applica scudo e Difesa una sola volta', () => {
    const { inventory, gold, attacks, ac } = equipment('fighter',
      ['leather_armor', 'plate_armor', 'shield', 'dagger', 'dagger'])
    expect(ac).toBe(21)
    expect(gold).toBe(12)
    expect(inventory.filter(i => i.equipped).map(i => i.ref)).toEqual(['plate_armor', 'shield', 'dagger', 'dagger'])
    expect(attacks).toHaveLength(1)
    expect(attacks[0]).toMatchObject({ weaponId: 'dagger', ability: 'dex', proficient: true })
  })

  it('scarta le armature e gli scudi senza competenza', () => {
    const { inventory, ac } = equipment('rogue', ['plate_armor', 'shield', 'leather_armor'])
    expect(inventory.filter(i => i.equipped).map(i => i.ref)).toEqual(['leather_armor'])
    expect(ac).toBe(14)
  })

  it('considera la Destrezza nel confronto anche quando la CA di base è inferiore', () => {
    const { inventory, ac } = equipment('fighter', ['chain_mail', 'studded_leather_armor'], 20)
    expect(inventory.filter(i => i.equipped).map(i => i.ref)).toEqual(['studded_leather_armor'])
    expect(ac).toBe(18)
  })

  it('lo scudo da solo non attiva lo stile Difesa', () => {
    expect(equipment('fighter', ['shield'], 10).ac).toBe(12)
  })
})
