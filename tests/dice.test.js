import { describe, expect, it } from 'vitest'
import { dieSizes, parseDice, prepareRoll, resolveRoll } from '../src/lib/dice.js'
import { attackInTurn, bonusParts, extraDamage, rollRules, spellAttack, spellFormulae, weaponRequest } from '../src/lib/rollRules.js'
import { defaultCharacter, normalizeCharacter } from '../src/lib/characterModel.js'
import { getWeapon, CLASSES, SPECIES, CONDITIONS, SPELLS } from '../src/lib/dataAccess.js'
import { attackFromWeapon, autofillDraft, buildCharacter, createDraft } from '../src/lib/characterBuilder.js'
import { combatOptions } from '../src/lib/combatOptions.js'
import { combatPatch } from '../src/lib/combat.js'
import { newTurn } from '../src/lib/combatState.js'
import { resolveDeathSave } from '../src/lib/health.js'

const actor = overrides => ({ ...defaultCharacter(), ...overrides })
const save = ability => ({ kind: 'save', ability })
const check = ability => ({ kind: 'ability', ability })
const skill = (skill, ability) => ({ kind: 'skill', skill, ability })
const attack = { kind: 'attack', ability: 'str', bonus: 3 }
const initiative = { kind: 'initiative' }

describe('dadi fisici e digitali', () => {
  it.each(dieSizes)('limiti del d%i e tiri manuali non validi', sides => {
    const plan = prepareRoll({ formula: 'd' + sides })
    expect(resolveRoll(plan, null, () => 0).total).toBe(1)
    expect(resolveRoll(plan, null, () => .99999).total).toBe(sides)
    for (const bad of [[], [0], [1.5], [sides + 1], [1, 2], ['2']]) expect(resolveRoll(plan, bad)).toBeNull()
  })
  it('conserva il dado naturale corretto, anche in parità e con dadi extra', () => {
    const plan = prepareRoll({ formula: '1d20', mode: 'disadvantage', bonus: -2, extra: '+1D4 − 1' })
    expect(plan.formula).toBe('2d20 + 1d4 − 1 − 2')
    const result = resolveRoll(plan, [20, 7, 4])
    expect(result).toMatchObject({ natural: 7, total: 8 })
    expect(result.dice[0].discarded).toBe(true)
    expect(resolveRoll(plan, [7, 7, 3]).total).toBe(7)
    const advantage = prepareRoll({ formula: 'd20', mode: 'advantage', bonus: 3 })
    expect(resolveRoll(advantage, [1, 16])).toMatchObject({ total: 19, natural: 16 })
    expect(resolveRoll(advantage, [20, 1]).natural).toBe(20)
    expect(resolveRoll(advantage, [10])).toBeNull()
  })
  it('raddoppia solo i dadi, compresi quelli aggiuntivi, e preserva i danni fissi', () => {
    const plan = prepareRoll({ formula: '2d6 + 1d8 + 3', extra: '1d4 + 2', critical: true, damage: true })
    expect(plan.formula).toBe('4d6 + 2d8 + 3 + 2d4 + 2')
    expect(resolveRoll(plan, [1, 2, 3, 4, 5, 6, 3, 2]).total).toBe(31)
    expect(resolveRoll(prepareRoll({ formula: '1', critical: true, bonus: -2, damage: true })).total).toBe(0)
    expect(resolveRoll(prepareRoll({ formula: 'd20', bonus: -2 }), [1]).total).toBe(-1)
  })
  it('rifiuta espressioni incomplete, eccessive e istruzioni', () => {
    for (const formula of ['', '2d6 +', '2d6 2d8', '0d4', '2d0', '1d1', 'd1001', '2.5d6', '1d6++3', 'alert(1)', '1d6*3', '1'.repeat(1000)])
      expect(parseDice(formula), formula).toBeNull()
    expect(prepareRoll({ formula: '60d6', critical: true })).toBeNull()
    expect(prepareRoll({ formula: '60d6', extra: '41d8' })).toBeNull()
    expect(prepareRoll({ formula: '1d6', mode: 'advantage' })).toBeNull()
    expect(spellFormulae({ description: '1d10, 2d10, 1d10, 3d10' })).toEqual(['1d10', '2d10', '3d10'])
  })
})

describe('regole del personaggio', () => {
  it.each(CLASSES.map(c => c.id))('%s applica i tratti di tutte le specie e le condizioni alla scheda creata', classId => {
    for (const species of SPECIES) {
      const draft = autofillDraft({ ...createDraft(), speciesId: species.id, classId, backgroundId: 'soldier', level: 1 }, SPELLS)
      const c = normalizeCharacter(buildCharacter(draft, SPELLS))
      expect(rollRules(c, save('wis')).mode, species.id).toBe(species.id === 'gnome' ? 'advantage' : 'normal')
      c.conditions = ['poisoned']
      expect(rollRules(c, check('wis')).mode).toBe('disadvantage')
      expect(rollRules(c, attack).mode).toBe('disadvantage')
      expect(rollRules(c, { kind: 'damage' }).mode).toBe('normal')
    }
  })
  it('Astuzia gnomesca solo sui tre TS mentali, anche per fonti qualificate', () => {
    const c = actor({ features: [{ id: 'gnome__gnomish_cunning@phb-2024-it' }] })
    for (const id of ['int', 'wis', 'cha', 'str', 'dex', 'con']) {
      expect(rollRules(c, save(id)).mode).toBe(['int', 'wis', 'cha'].includes(id) ? 'advantage' : 'normal')
      expect(rollRules(c, check(id)).mode).toBe('normal')
    }
    c.features[0].custom = true
    expect(rollRules(c, save('int')).mode).toBe('normal')
  })
  it.each([['elf', 'charm'], ['halfling', 'fear'], ['dwarf', 'poison']])('%s chiede il motivo del TS', (speciesId, question) => {
    const c = actor({ speciesId })
    expect(rollRules(c, save('con')).mode).toBe('normal')
    expect(rollRules(c, save('con'), { [question]: true }).mode).toBe('advantage')
    expect(rollRules(c, check('con'), { [question]: true }).mode).toBe('normal')
  })
  it('multiclasse, competenza, maestria, valori inseriti, bonus iniziativa ed esaurimento', () => {
    const c = actor({ classes: [{ classId: 'barbarian', level: 2 }, { classId: 'fighter', level: 3, subclassId: 'champion' }],
      initiativeAddDex: false, initiativeBonus: 7, exhaustion: 2,
      skillProfSources: { athletics: [{ level: 2 }] }, savingThrowProfs: { str: true } })
    c.abilities.str = 16
    c.abilities.dex = 14
    expect(rollRules(c, skill('athletics', 'str'))).toMatchObject({ mode: 'advantage', base: 9, bonus: 5 })
    expect(rollRules(c, save('str')).bonus).toBe(2)
    expect(rollRules(c, save('dex')).mode).toBe('advantage')
    expect(rollRules(c, initiative)).toMatchObject({ mode: 'advantage', bonus: 3 })
    expect(rollRules(c, attack).criticalAt).toBe(19)
    c.skillOverrides.athletics = { mode: 'bonus', value: -1 }
    expect(rollRules(c, skill('athletics', 'str')).bonus).toBe(-5)
    expect(rollRules(c, { kind: 'damage', damageBonus: 3 }).bonus).toBe(3)
    expect(rollRules(c, { kind: 'free' }).bonus).toBe(0)
  })
  it('competenze di armatura, Furtività, bonus magico manuale e concentrazione', () => {
    const c = actor({ equipment: [{ ref: 'chain_mail', equipped: true }], features: [{ id: 'war_caster' }],
      spellcasting: { ability: 'wis', manualStats: { attackBonus: 8 } } })
    expect(rollRules(c, save('dex')).mode).toBe('disadvantage')
    c.armorProficiencies = ['heavy']
    expect(rollRules(c, save('dex')).mode).toBe('normal')
    expect(rollRules(c, skill('stealth', 'dex')).mode).toBe('disadvantage')
    c.equipment[0].equipped = false
    expect(rollRules(c, skill('stealth', 'dex')).mode).toBe('normal')
    expect(rollRules(c, { kind: 'spellAttack' }).bonus).toBe(8)
    expect(rollRules(c, { ...save('con'), concentration: true }).mode).toBe('advantage')
    expect(rollRules(c, save('con')).mode).toBe('normal')
  })
})

describe('condizioni, durata e combattimento', () => {
  const cases = {
    blinded: [check('wis'), { needsVision: true }, 'fail'], deafened: [check('wis'), { needsHearing: true }, 'fail'],
    charmed: [attack, { charmer: true }, 'blocked'], grappled: [attack, { otherTarget: true }, 'disadvantage'],
    frightened: [check('str'), { fearVisible: true }, 'disadvantage'], invisible: [initiative, {}, 'advantage'],
    incapacitated: [initiative, {}, 'disadvantage'], poisoned: [initiative, {}, 'disadvantage'],
    prone: [attack, {}, 'disadvantage'], restrained: [save('dex'), {}, 'disadvantage'],
    paralyzed: [save('str'), {}, 'fail'], petrified: [save('dex'), {}, 'fail'],
    unconscious: [save('str'), {}, 'fail'], stunned: [save('dex'), {}, 'fail'],
  }
  it.each(CONDITIONS.map(c => c.id))('%s applica la regola al tiro pertinente', id => {
    const c = actor({ conditions: [id] })
    const [request, answers, type] = cases[id]
    const rule = rollRules(c, request, answers)
    if (['blocked', 'fail'].includes(type)) expect(rule.blockReason).toBe(type)
    else expect(rule.mode).toBe(type)
    if (Object.keys(answers).length) expect(rollRules(c, request)).toMatchObject({ mode: 'normal', blockReason: undefined })
  })
  it('un vantaggio annulla più svantaggi, salvo bersaglio che vede il PG', () => {
    const c = actor({ conditions: ['invisible', 'prone', 'poisoned'] })
    expect(rollRules(c, attack)).toMatchObject({ mode: 'normal', cancelled: true })
    expect(rollRules(c, attack, { unseen: false }).mode).toBe('disadvantage')
    expect(rollRules(c, { kind: 'spellAttack' }).cancelled).toBe(true)
    expect(rollRules(c, save('wis')).mode).toBe('normal')
  })
  it('bersaglio prono, incosciente o paralizzato, vicino e lontano', () => {
    const c = actor()
    const target = { prone: true }
    expect(rollRules(c, attack, { target }).mode).toBe('disadvantage')
    expect(rollRules(c, attack, { target, near: true }).mode).toBe('advantage')
    expect(rollRules(c, attack, { target: { unconscious: true } })).toMatchObject({ mode: 'normal', criticalOnHit: false })
    expect(rollRules(c, attack, { target: { paralyzed: true }, near: true })).toMatchObject({ mode: 'advantage', criticalOnHit: true })
    expect(c.conditions).toEqual([])
    expect(rollRules(c, attack).mode).toBe('normal')
  })
  it('distingue il bonus magico manuale dalla caratteristica di una magia di specie', () => {
    const c = actor({ spellcasting: { ability: 'int', manualStats: { attackBonus: 7 } } })
    c.abilities.cha = 16
    expect(spellAttack(c)).toMatchObject({ ability: 'int', manual: true, bonus: 7 })
    const spell = spellAttack(c, { ability: 'cha', name: 'Luce' })
    expect(spell.bonus).toBe(5)
    expect(bonusParts(c, spell, 5).map(p => p.value)).toEqual([3, 2])
    expect(bonusParts(c, spellAttack(c), 7).map(p => p.value)).toEqual([7])
  })
  it('gittata e stili si applicano solo al tiro pertinente', () => {
    const c = actor({ featureChoices: { fighting_style: ['archery'] } })
    const bow = weaponRequest(attackFromWeapon(getWeapon('shortbow'), c.abilities, true))
    expect(rollRules(c, bow, { longRange: true })).toMatchObject({ mode: 'disadvantage', bonus: 4 })
    c.features = [{ id: 'sharpshooter' }]
    expect(rollRules(c, bow, { longRange: true, closeRange: true }).mode).toBe('normal')
    expect(rollRules(c, attack).bonus).toBe(3)
  })
  it('schivata, mira e cambi di turno non modificano i tiri passati', () => {
    let c = actor({ combat: newTurn(), features: [{ id: 'steady_aim' }] })
    const dodge = { ...c, ...combatPatch(c, 'dodge') }
    expect(rollRules(dodge, save('dex')).mode).toBe('advantage')
    expect(rollRules({ ...dodge, conditions: ['grappled'] }, save('dex')).mode).toBe('normal')
    c = normalizeCharacter({ ...c, ...combatPatch(c, 'steady_aim') })
    expect(rollRules(c, attack).mode).toBe('advantage')
    c = { ...c, ...combatPatch(c, 'attack', { weapon: 'unarmed', hit: false, attackRoll: 'd20 + 3 = 9', damageRoll: '1d6 = 6' }) }
    expect(rollRules(c, attack).mode).toBe('normal')
    expect(c.combat.log.at(-1).detail).toBe('d20 + 3 = 9')
  })
  it('usa i dadi del profilo attivo e i danni ridotti per il secondo colpo', () => {
    const c = actor({ combat: newTurn(), classes: [{ classId: 'rogue', level: 5 }] })
    c.abilities.str = 16
    c.attacks = [attackFromWeapon(getWeapon('longsword'), c.abilities, true)]
    const action = combatOptions(c).options.find(o => o.id === 'attack')
    const weapon = action.weapons[0]
    const both = attackInTurn(c, weapon, action, false, true)
    expect(both).toMatchObject({ formula: '1d10', bonus: 6, damageBonus: 3 })
    expect(attackInTurn(c, weapon, { id: 'nick' }, false, false).damageBonus).toBe(0)
    expect(weaponRequest(c.attacks[0], true)).toMatchObject({ formula: '1d8', versatile: '1d10' })
    expect(extraDamage(c)[0].formula).toBe('3d6')
  })
  it('tiri salvezza contro morte distinguono il d20 naturale dal totale', () => {
    const c = actor({ hp: { current: 0, max: 10 }, features: [{ id: 'champion__survivor' }], exhaustion: 2 })
    expect(rollRules(c, { kind: 'death' })).toMatchObject({ mode: 'advantage', survivor: true, bonus: -4 })
    expect(resolveDeathSave(c, 12, 8).deathSaves.failures).toBe(1)
    expect(resolveDeathSave(c, 1, 12).deathSaves.failures).toBe(2)
    expect(resolveDeathSave(c, 18, 14, true).hp.current).toBe(1)
  })
})
