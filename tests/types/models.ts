// Compiled by npm run typecheck. The negative cases fail the build if a
// boundary silently widens to any or loses its discriminant.
import { defaultCharacter } from '../../src/lib/characterModel.js'
import { newTurn, movement } from '../../src/lib/combatState.js'
import { attackFromWeapon } from '../../src/lib/creationEquipment.js'
import { toCharacterSpell } from '../../src/lib/spellCatalog.js'
import { spellOptions } from '../../src/lib/creationSpells.js'
import { levelUpDraft, totalLevel, validateLevelUp } from '../../src/lib/levelUp.js'
import equipment from '../../src/data/equipment.json'
import spells from '../../src/data/spells.json'
import type { createEncounterSession } from '../../src/lib/encounterSession'
import type { Character, CombatState, EncounterState, Participant, Spell, TableCommand, Weapon } from '../../src/lib/models'

const weapons: Weapon[] = equipment.weapons
const catalog: Spell[] = spells
const weapon = weapons[0]
const spell = catalog[0]
const character: Character = defaultCharacter()
const turn: CombatState = newTurn()
character.attacks.push(attackFromWeapon(weapon, character.abilities, true))
character.spellcasting.spells.push(toCharacterSpell(spell))
movement({ ...character, combat: turn })
const draft = levelUpDraft(character, 'wizard')
if (draft) {
  validateLevelUp(draft)
  spellOptions(draft, catalog)
  // @ts-expect-error a spell selection requires a spell catalog
  spellOptions(draft, weapons)
}
// @ts-expect-error a class level must be numeric
totalLevel({ classes: [{ classId: 'wizard', level: '1', subclassId: '' }] })
// @ts-expect-error a sheet outside combat has no current turn
movement({ ...character, combat: null })
// @ts-expect-error a spell does not have weapon properties
attackFromWeapon(spell, character.abilities, true)
// @ts-expect-error a weapon is not a spell
toCharacterSpell(weapon)
if (turn.strike) {
  // @ts-expect-error a combat strike records the outcome, not a damage total
  turn.strike.hit = 12
}

declare const encounter: EncounterState
declare const actor: Participant
declare const session: ReturnType<typeof createEncounterSession>
encounter.participants.push(actor)
// @ts-expect-error a participant stores numeric HP rather than the sheet's HP object
actor.hp = character.hp
const seat = { op: 'command', id: actor.id, version: 'v1' } as const
const command: TableCommand = { ...seat, kind: 'move', cell: 11 }
session.receive(command, actor.id)
session.receive({ ...seat, kind: 'attack', target: 'b', attack: 0 }, actor.id)
// @ts-expect-error the relay must bind commands to a version
session.receive({ op: 'command', id: actor.id, kind: 'next' }, actor.id)
// @ts-expect-error the player cannot submit an authoritative damage result
session.receive({ ...seat, kind: 'attack', target: 'b', attack: 0, damage: 50 }, actor.id)
// @ts-expect-error a handoff needs a recipient and a quantity
session.receive({ ...seat, kind: 'grip', operation: 'give', slot: 2 }, actor.id)
// @ts-expect-error GM-only changes must not enter the player command path
session.receive({ ...seat, kind: 'health', amount: 10 }, actor.id)
