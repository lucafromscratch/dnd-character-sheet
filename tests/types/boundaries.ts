// These contracts are compiled, never executed. A widened type fails the
// corresponding @ts-expect-error check during npm run typecheck.
import { read, transaction } from '../../src/lib/data/browserStorage.js'
import { isStoredSheet, type SheetInput } from '../../src/lib/sheetSchema'
import { encounters, saveMap } from '../../src/lib/mapLibrary.js'
import { startingHp } from '../../src/lib/creationHp.js'
import { multiclassCasterLevel } from '../../src/lib/multiclass.js'
import { takeDamage } from '../../src/lib/health.js'
import { lifeOf } from '../../src/lib/tableLife.js'
import type { Character, EncounterRecord, Participant } from '../../src/lib/models'

declare const input: unknown
declare const sheet: Character
declare const actor: Participant
declare const encounter: EncounterRecord

const partial: SheetInput = { name: 'Lia', hitDice: [{ die: 8 }], hp: { current: 3 } }
if (isStoredSheet(input)) {
  const name: string | undefined = input.name
  partial.name = name
  // @ts-expect-error a stored sheet is still partial until normalized
  takeDamage(input, 1)
}
// @ts-expect-error an imported skill must carry its sources as an array
partial.skillProfSources = { stealth: 1 }
// @ts-expect-error the hit die may be numeric, the HP total cannot be text
partial.hp = { current: '5' }

transaction(['archive'], 'readonly', db => {
  const count: Promise<number> = read(db.archive.count())
  // @ts-expect-error the transaction did not acquire the character store
  db.characters.clear()
  return count
})
// @ts-expect-error reject store names outside the IndexedDB schema
transaction(['characterCard'], 'readwrite', () => undefined)
// @ts-expect-error only database upgrades can change the version
transaction(['characters'], 'versionchange', () => undefined)

encounters.save(encounter.encounter, encounter)
saveMap(encounter.encounter.grid)
// @ts-expect-error the map alone cannot replace the encounter
encounters.save(encounter.encounter.grid, encounter)
// @ts-expect-error compare-and-swap needs both ID and revision
saveMap(encounter.encounter.grid, { id: 'm' })

startingHp({ classId: 'wizard', level: 2, hpMethod: 'roll', hpRolls: [4] }, 1)
multiclassCasterLevel(sheet.classes)
// @ts-expect-error a hit die roll is a number
startingHp({ classId: 'wizard', level: 2, hpRolls: ['4'] }, 1)
// @ts-expect-error levels are numeric
multiclassCasterLevel([{ classId: 'wizard', level: '2', subclassId: '' }])
takeDamage(sheet, 3)
lifeOf(actor)
// @ts-expect-error a participant stores numeric HP, not sheet vitals
takeDamage(actor, 2)
// @ts-expect-error the table needs a pawn with a team
lifeOf(sheet)
