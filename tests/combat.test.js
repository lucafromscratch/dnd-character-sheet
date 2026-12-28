import { describe, it, expect } from 'vitest'
import { CLASSES, SPELLS } from '../src/lib/dataAccess.js'
import { createDraft, buildCharacter, autofillDraft, validateStep } from '../src/lib/characterBuilder.js'
import { normalizeCharacter, defaultCharacter } from '../src/lib/characterModel.js'
import { newTurn, movement } from '../src/lib/combatState.js'
import { combatOptions } from '../src/lib/combatOptions.js'
import { ammoRecovery, combatRecovery, hasRecovery } from '../src/lib/combatSupplies.js'
import { combatChange, combatPatch, canUndoCombat } from '../src/lib/combat.js'
import { restPatch } from '../src/lib/health.js'
import { makeModel } from '../src/lib/customContent.js'

const actor = (classId = 'fighter', level = 4) => {
  const draft = autofillDraft({ ...createDraft(), speciesId: 'human', classId, backgroundId: 'soldier', level }, SPELLS)
  return normalizeCharacter({ ...buildCharacter(draft, SPELLS), combat: newTurn() })
}
function play(c, id, data) {
  const patch = combatPatch(c, id, data)
  expect(patch, id).toBeTruthy()
  return { ...c, ...patch }
}
const menu = c => combatOptions(c).options
const option = (c, id) => menu(c).find(o => o.id === id)
const gear = (ref, equipped = true, qty = 1) => ({ id: 'item-' + ref, ref, name: ref, equipped, qty })

describe('Turno e salvataggio', () => {
  it.each(CLASSES.map(c => c.id))('%s gestisce attacco, cambio turno e reazione', id => {
    let c = actor(id)
    expect(option(c, 'second_wind') != null).toBe(id === 'fighter')
    expect(new Set(menu(c).map(o => o.id)).size).toBe(menu(c).length)
    c = play(c, 'attack', { weapon: 'unarmed' })
    expect(combatPatch(c, 'dash')).toBeNull()
    c = play(c, 'end')
    expect(combatPatch(c, 'move', { feet: 5 })).toBeNull()
    c = play(c, 'opportunity')
    expect(combatPatch(c, 'otherReaction')).toBeNull()
    c = normalizeCharacter(JSON.parse(JSON.stringify(c)))
    expect(c.combat).toMatchObject({ waiting: true, reaction: true, action: true })
    expect(play(c, 'next').combat).toEqual(newTurn(2))
    expect(play(c, 'finish').combat).toBeNull()
    expect(restPatch(c, 'long').combat).toBeNull()
    expect(restPatch(c, 'short').combat).toBeNull()
  })
  it('ignora input malformati e riavvii doppi', () => {
    expect(normalizeCharacter({ combat: { turn: -1 } }).combat).toBeNull()
    expect(normalizeCharacter({ combat: { turn: 1, light: {}, log: [null], ready: true } }).combat).toEqual(newTurn())
    const c = play(defaultCharacter(), 'start')
    for (const id of ['start', 'next', 'arbitrary', 'ready', 'attack', 'stand', 'swap', 'second_wind']) {
      expect(combatPatch(c, id), id).toBeNull()
    }
  })
  it('prepara, ignora, esegue o lascia scadere la risposta', () => {
    const ready = { trigger: 'Scatta la trappola', response: 'Mi sposto' }
    const c = play(actor(), 'ready', ready)
    expect(c.combat).toMatchObject({ action: true, reaction: false, ready })
    const waiting = play(c, 'end')
    expect(play(waiting, 'release').combat).toMatchObject({ reaction: true, ready: null })
    expect(play(waiting, 'cancelReady').combat).toMatchObject({ reaction: false, action: true })
    expect(play(waiting, 'next').combat.ready).toBeNull()
    expect(combatPatch(play(waiting, 'opportunity'), 'release')).toBeNull()
    expect(combatPatch(play(c, 'action_surge'), 'ready', ready)).toBeNull()
    expect(combatPatch(play(actor(), 'otherReaction'), 'ready', ready)).toBeNull()
  })
  it('un nuovo turno non ripristina le risorse e una correzione esterna invalida annulla', () => {
    const c = actor()
    c.hp.current = 1
    const change = combatChange(c, 'second_wind', { roll: 5 })
    const healed = { ...c, ...change.patch }
    expect(healed.hp.current).toBe(10)
    expect(canUndoCombat(healed, change)).toBe(true)
    expect({ ...healed, ...change.before }).toEqual(c)
    expect(canUndoCombat({ ...healed, hp: { ...healed.hp, current: 8 } }, change)).toBe(false)
    expect(play(play(healed, 'end'), 'next').resources.second_wind.used).toBe(1)
    expect(combatPatch(healed, 'second_wind', { roll: 10 })).toBeNull()
  })
  it('esclude valori di dadi mancanti o fuori scala e usa la media di default', () => {
    const draft = autofillDraft({ ...createDraft(), name: 'Test', level: 4, speciesId: 'human', classId: 'fighter', backgroundId: 'soldier' }, SPELLS)
    for (const hpRolls of [[7].concat(Array(1), 7), [7, 0, 7], [11, 6, 6], [1, 2], [4, 5.2, 6]]) {
      expect(validateStep({ ...draft, hpRolls }, 'review')).toContain('hpRolls')
    }
    expect(buildCharacter({ ...draft, hpRolls: [7, 8, 7] }, SPELLS).hp.max).toBe(buildCharacter(draft, SPELLS).hp.max + 4)
  })
})

describe('Movimento in piedi, prima della conversione per il display', () => {
  it('terreno difficile, strisciare, rialzarsi, scatto e correzione', () => {
    let c = play({ ...actor(), conditions: ['prone', 'poisoned'] }, 'terrain')
    c = play(c, 'move', { feet: 5 })
    expect(movement(c)).toMatchObject({ remaining: 15, rate: 3 })
    c = play(c, 'stand')
    expect(c.conditions).toEqual(['poisoned'])
    expect(combatPatch(c, 'move', { feet: 1 })).toBeNull()
    c = play(c, 'dash')
    expect(movement(c).remaining).toBe(30)
    c = play(c, 'correct', { feet: 22 })
    expect(movement(c).remaining).toBe(22)
    expect(combatPatch(c, 'correct', { feet: 61 })).toBeNull()
    expect(combatPatch(c, 'move', { feet: -1 })).toBeNull()
  })
  it('reagisce alle condizioni e all’esaurimento senza dimenticare le distanze', () => {
    const c = play({ ...actor(), exhaustion: 2 }, 'move', { feet: 10 })
    expect(movement(c).remaining).toBe(10)
    expect(movement({ ...c, conditions: ['grappled'] }).remaining).toBe(0)
    expect(combatPatch({ ...c, conditions: ['incapacitated'] }, 'opportunity')).toBeNull()
    expect(combatPatch({ ...c, hp: { current: 0 } }, 'action_surge')).toBeNull()
  })
})

describe('Opzioni derivate dalle capacità', () => {
  it.each([
    ['barbarian', 'rage', 'rage'],
    ['bard', 'bardic_inspiration', 'bardic_inspiration'],
    ['cleric', 'channel_divinity_cleric', 'channel_divinity_cleric'],
    ['druid', 'wild_shape', 'wild_shape'],
    ['monk', 'flurry', 'monks_focus'],
    ['sorcerer', 'innate_sorcery', 'innate_sorcery'],
  ])('%s scala la risorsa del privilegio e rispetta il costo del turno', (classId, id, pool) => {
    const c = actor(classId)
    const spent = play(c, id)
    expect(spent.resources[pool].used).toBe(1)
    expect(spent.combat).toMatchObject({ bonus: classId !== 'cleric', action: classId === 'cleric' })
    expect(combatPatch(spent, id)).toBeNull()
  })

  it('il paladino distingue la cura personale da quella di un alleato, anche a quota 100', () => {
    const c = actor('paladin', 20)
    c.hp.current -= 10
    const healed = play(c, 'lay_on_hands', { amount: 5 })
    expect(healed.hp.current).toBe(c.hp.max - 5)
    const next = play(play(healed, 'end'), 'next')
    expect(combatPatch(next, 'lay_on_hands', { amount: 96 })).toBeNull()
    const ally = play(next, 'lay_on_hands', { amount: 95, ally: true })
    expect(ally.hp).toEqual(healed.hp)
    expect(combatOptions(ally).pools.lay_on_hands.remaining).toBe(0)
  })

  it('il warlock spende uno slot del patto e lo recupera con il riposo breve', () => {
    const c = actor('warlock')
    const spell = menu(c).find(o => o.ways?.some(w => w.key === 'pact'))
    const cast = play(c, spell.id, { payment: 'pact' })
    expect(cast.spellcasting.slots.pact.used).toBe(1)
    expect(restPatch(cast, 'short').spellcasting.slots.pact.used).toBe(0)
  })

  it('il ranger può lanciare Marchio del Cacciatore spendendo un uso o uno slot', () => {
    const c = actor('ranger')
    c.spellcasting.spells = [{ id: 'mark', catalogId: 'hunters_mark', castingTime: '1 azione bonus', prepared: true, level: 1 }]
    const free = play(c, 'spell/mark', { payment: 'free' })
    expect(free.resources.favored_enemy.used).toBe(1)
    expect(free.combat).toMatchObject({ bonus: true, slotUsed: false })
    expect(play(c, 'spell/mark', { payment: '1' }).spellcasting.slots[1].used).toBe(1)
  })

  it('affianca privilegi di più classi senza duplicare le azioni', () => {
    let c = actor('rogue')
    const fighter = actor()
    c.classes.push(...fighter.classes)
    c.features.push(...fighter.features)
    c = play(c, 'quickDash')
    expect(c.combat).toMatchObject({ dashes: 1, action: false, bonus: true })
    expect(option(c, 'second_wind').reason).toBe('spent')
    c = play(play(c, 'dash'), 'action_surge')
    expect(play(c, 'dash').combat.dashes).toBe(3)
    expect(combatPatch(c, 'action_surge')).toBeNull()
  })
  it('il guerriero al 5° effettua due attacchi per azione', () => {
    let c = actor('fighter', 5)
    for (let i = 0; i < 2; i++) {
      if (i) c = play(c, 'action_surge')
      c = play(c, 'attack', { weapon: 'unarmed' })
      expect(c.combat.attacks).toBe(1)
      c = play(c, 'attack', { weapon: 'unarmed' })
      expect(combatPatch(c, 'attack', { weapon: 'unarmed' })).toBeNull()
    }
  })
  it('abilita solo i talenti personali esplicitamente marcati e rispetta la ricarica breve', () => {
    const model = makeModel('feats', { name: 'Scudo', benefits: { uses: 1, recharge: 'short', combat: 'reaction' } }, 'test')
    const c = actor()
    c.features.push({ ...model, customFeat: true })
    const spent = play(c, 'custom/test')
    expect(spent.combat.reaction).toBe(true)
    expect(restPatch(spent, 'short').resources.test.used).toBe(0)
    expect(option(play(play(spent, 'end'), 'next'), 'custom/test').reason).toBe('depleted')
  })
  it('rispetta tempi di lancio, slot condivisi e limite per turno', () => {
    const c = actor('wizard')
    const spell = { level: 1, prepared: true, name: 'Prova' }
    c.spellcasting.spells = ['azione', 'azione bonus', 'reazione', '1 minuto'].map((castingTime, id) =>
      ({ ...spell, id: String(id), castingTime }))
    expect(option(c, 'spell/3')).toBeUndefined()
    const paid = play(c, 'spell/1', { payment: '1' })
    expect(paid.spellcasting.slots[1].used).toBe(1)
    expect(combatPatch(paid, 'spell/0', { payment: '2' })).toBeNull()
    expect(play(play(paid, 'end'), 'spell/2', { payment: '2' }).combat.reaction).toBe(true)
  })
})

describe('Equipaggiamento nel turno', () => {
  const weapons = c => option(c, 'attack').weapons
  const armed = (...refs) => ({ ...actor(), attacks: [], equipment: refs.map(ref => gear(ref)), weaponMasteries: refs })

  it('mostra in anteprima solo le armi equipaggiate, senza creare il turno né duplicare gli attacchi', () => {
    const c = { ...actor(), combat: null }
    const attack = c.attacks[0]
    const item = c.equipment.find(i => i.ref === attack.weaponId)
    const preview = structuredClone(c)
    expect(weapons(c).some(w => w.id === attack.id)).toBe(true)
    expect(c).toEqual(preview)
    expect(combatPatch(c, 'attack', { weapon: attack.id })).toBeNull()
    item.equipped = false
    const started = play(c, 'start')
    expect(weapons(started).some(w => w.id === attack.id)).toBe(false)
    expect(combatPatch(started, 'attack', { weapon: attack.id })).toBeNull()
    started.equipment.push({ ...item, id: 'copy', equipped: true })
    expect(weapons(started).some(w => w.id === attack.id)).toBe(false)
    let prepared = { ...started, combat: null }
    for (const row of menu(prepared).filter(o => o.operation === 'stow')) prepared = play(prepared, row.id)
    prepared = play(prepared, 'draw/equipment/copy')
    expect(weapons(prepared).filter(w => w.id === attack.id)).toHaveLength(1)
    item.equipped = true
    expect(weapons(prepared).filter(w => w.id === attack.id)).toHaveLength(1)
  })

  it('rispetta il collegamento esatto delle armi personali, gli attacchi autonomi e i vecchi nomi', () => {
    const c = armed('shortsword')
    const custom = { id: 'blade', name: 'Spada corta', custom: true, equipmentId: 'copy', mastery: 'vex', ability: 'dex' }
    c.equipment.push({ ...gear('shortsword', false), id: 'copy', ref: undefined, custom: true })
    c.attacks = [custom, { id: 'legacy', name: 'Spada corta', ability: 'str' },
      { ...custom, id: 'magic', equipmentId: undefined, name: 'Artigli' }]
    expect(weapons(c).map(w => w.id)).toEqual(['legacy', 'magic'])
    c.equipment[0].equipped = false
    c.equipment[1].equipped = true
    c.attacks[2].equipped = false
    expect(weapons(normalizeCharacter(c)).map(w => w.id)).toEqual(['blade'])
    expect(weapons(c)[0].masteryId).toBe('vex')
  })

  it('ricava gli attacchi dallo zaino, esclude un arco in mischia e richiede due mani libere', () => {
    const c = armed('longbow', 'dagger')
    c.equipment.push(gear('arrows', false))
    const [bow, dagger] = weapons(c)
    expect(bow).toMatchObject({ melee: false, masteryId: 'slow', dice: '1d8' })
    expect(dagger.drawThrow).toBe(true)
    expect(option(c, 'opportunity').weapons).toEqual([])
    expect(combatPatch(c, 'opportunity', { weapon: bow.id })).toBeNull()
    const holding = play(c, 'draw/equipment/item-dagger')
    expect(option(holding, 'opportunity').weapons.map(w => w.id)).toEqual([dagger.id])
    expect(combatPatch(holding, 'attack', { weapon: bow.id })).toBeNull()
    c.equipment.push(gear('shield'))
    expect(weapons(c).map(w => w.id)).toEqual([dagger.id])
    expect(combatPatch(c, 'attack', { weapon: bow.id })).toBeNull()
    c.equipment.at(-1).equipped = false
    expect(play(c, 'attack', { weapon: bow.id }).combat.action).toBe(true)
    expect(c.attacks).toEqual([])
  })

  it('riconosce due esemplari della stessa arma leggera e ricontrolla quantità e scudo', () => {
    const c = armed('dagger')
    const weapon = weapons(c)[0].id
    const hit = play(c, 'attack', { weapon, hit: true })
    expect(option(hit, 'nick')).toBeUndefined()
    hit.equipment[0].qty = 2
    expect(option(hit, 'nick').weapons[0].id).toBe(weapon)
    expect(play(hit, 'nick', { weapon }).combat).toMatchObject({ extra: true, bonus: false })
    hit.equipment.push(gear('shield'))
    expect(combatPatch(hit, 'nick', { weapon })).toBeNull()
    expect(option(hit, 'light')).toBeUndefined()
  })

  it('due attacchi configurati sulla stessa arma non contano come due armi leggere', () => {
    const c = armed('dagger')
    c.attacks = ['one', 'two'].map(id => ({ id, weaponId: 'dagger', ability: 'dex' }))
    const result = play(c, 'attack', { weapon: 'one', hit: true })
    expect(option(result, 'nick')).toBeUndefined()
    expect(option(result, 'light')).toBeUndefined()
  })

  it('gestisce i costi degli oggetti e rifiuta oggetti riposti dopo aver aperto la scelta', () => {
    let c = { ...actor('fighter', 5), equipment: [gear('net'), gear('potion_of_healing'), gear('rope')] }
    const use = ref => menu(c).find(o => o.item?.ref === ref)
    expect(use('potion_of_healing').group).toBe('bonus')
    c = play(c, use('net').id)
    expect(c.combat).toMatchObject({ attacks: 1, action: true, bonus: false })
    expect(combatPatch(c, use('rope').id)).toBeNull()
    const potion = use('potion_of_healing').id
    c.equipment[1].equipped = false
    expect(combatPatch(c, potion)).toBeNull()
    expect(play(c, 'attack', { weapon: 'unarmed' }).combat.attacks).toBe(0)
  })

  it('applica i limiti di armatura del barbaro e del monaco', () => {
    const barbarian = { ...actor('barbarian'), equipment: [gear('chain_mail')] }
    expect(option(barbarian, 'rage').reason).toBe('heavyArmor')
    const monk = { ...actor('monk'), equipment: [gear('shield')] }
    expect(option(monk, 'martial_arts').reason).toBe('unarmored')
    expect(combatPatch(monk, 'martial_arts')).toBeNull()
  })

  it.each([
    ['handaxe', 'vex'], ['longsword', 'sap'], ['longbow', 'slow'], ['warhammer', 'push'],
    ['quarterstaff', 'topple'], ['greatsword', 'graze'],
  ])('%s permette %s solo con addestramento ed esito corretto, una volta per attacco', (ref, mastery) => {
    const c = armed(ref)
    if (ref === 'longbow') c.equipment.push(gear('arrows', false))
    const weapon = weapons(c)[0].id
    const id = 'mastery/' + mastery
    const hit = mastery !== 'graze'
    expect(option(c, id)).toBeUndefined()
    expect(option(play(c, 'attack', { weapon, hit: !hit }), id)).toBeUndefined()
    const result = normalizeCharacter(play(c, 'attack', { weapon, hit }))
    expect(option(result, id)).toMatchObject({ group: 'followUp', cost: 'free', mastery })
    if (mastery === 'topple') expect(option(result, id).dc).toBe(10 + weapons(c)[0].mod)
    if (mastery === 'graze') expect(option(result, id).damage).toBe(weapons(c)[0].mod)
    const resolved = play(result, id)
    expect(resolved.combat).toMatchObject({ action: true, bonus: false, reaction: false })
    expect(combatPatch(resolved, id)).toBeNull()
    expect(combatPatch(play(result, 'end'), id)).toBeNull()
    expect(combatPatch({ ...result, weaponMasteries: [] }, id)).toBeNull()
    result.equipment[0].equipped = false
    expect(combatPatch(result, id)).toBeNull()
  })

  it('Doppio fendente richiede la stessa arma, non consuma il bonus e non si ripete', () => {
    let c = armed('halberd', 'greataxe')
    const [first] = weapons(c)
    const second = { id: 'gear/item-greataxe' }
    c = play(c, 'attack', { weapon: first.id, hit: true })
    expect(option(c, 'mastery/cleave').weapons[0].cleaveDamage).toBe(0)
    expect(combatPatch(c, 'mastery/cleave', { weapon: second.id })).toBeNull()
    c = play(c, 'mastery/cleave', { weapon: first.id, hit: true })
    expect(c.combat).toMatchObject({ bonus: false, extra: false, cleaved: true })
    c = play(c, 'stow/right/equipment/item-halberd')
    c = play(c, 'draw/equipment/item-greataxe')
    c = play(play(c, 'action_surge'), 'attack', { weapon: second.id, hit: true })
    expect(option(c, 'mastery/cleave')).toBeUndefined()
  })

  it('l’attacco di opportunità può attivare la maestria anche fuori turno', () => {
    const c = armed('handaxe')
    const off = play(play(c, 'end'), 'opportunity', { weapon: weapons(c)[0].id, hit: true })
    expect(play(off, 'mastery/vex').combat).toMatchObject({ waiting: true, reaction: true, action: false })
    expect(option(play(off, 'next'), 'mastery/vex')).toBeUndefined()
  })
})

describe('Consumi nello Zaino', () => {
  const withItems = (...equipment) => ({ ...actor('fighter', 5), attacks: [], equipment })
  const use = (c, ref) => menu(c).find(o => o.item?.ref === ref)
  const shot = c => ({ weapon: option(c, 'attack').weapons[0].id, hit: false })

  it.each([
    ['shortbow', 'arrows'], ['longbow', 'arrows'], ['sling', 'sling_bullets'],
    ['hand_crossbow', 'bolts'], ['light_crossbow', 'bolts'], ['heavy_crossbow', 'bolts'],
    ['pistol', 'firearm_bullets'], ['musket', 'firearm_bullets'], ['blowgun', 'needles'],
  ])('%s consuma solo %s anche se manca il bersaglio', (weapon, ammo) => {
    const other = ammo === 'arrows' ? 'bolts' : 'arrows'
    const c = withItems(gear(weapon), gear(other), gear(ammo, false, 2))
    const before = structuredClone(c)
    const input = shot(c)
    expect(combatPatch(c, 'attack', { ...input, hit: 'no' })).toBeNull()
    const change = combatChange(c, 'attack', input)
    const after = { ...c, ...change.patch }
    expect(c).toEqual(before)
    expect(after.equipment.map(i => i.qty)).toEqual([1, 1, 1])
    expect(ammoRecovery(after)).toMatchObject({ used: 1, limit: 0, rows: [{ ref: ammo, suggested: 0 }] })
    expect(combatPatch(after, 'finish', { recovery: { [ammo]: 1 } })).toBeNull()
    expect(after.combat.log.at(-1).detail).toContain('2 → 1')
    expect(canUndoCombat(after, change)).toBe(true)
    expect({ ...after, ...change.before }).toEqual(before)
    after.equipment = after.equipment.slice(0, 2)
    expect(canUndoCombat(after, change)).toBe(false)
    expect(option(after, 'attack').empty[0].supply.remaining).toBe(0)
    expect(combatPatch(after, 'attack', input)).toBeNull()
  })

  it('somma i gruppi, usa prima quello equipaggiato e mantiene la maestria dell’ultima freccia', () => {
    let c = withItems(gear('longbow'), gear('arrows', false), gear('arrows@#srd'))
    c.weaponMasteries = ['longbow']
    const input = { ...shot(c), hit: true }
    expect(option(c, 'attack').weapons[0].supply.remaining).toBe(2)
    c = play(c, 'attack', input)
    expect(c.equipment[2]).toMatchObject({ qty: 0, equipped: false })
    expect(c.equipment[1].qty).toBe(1)
    c = normalizeCharacter(play(c, 'attack', input))
    expect(c.equipment[1].qty).toBe(0)
    c = play(c, 'mastery/slow')
    c = play(c, 'action_surge')
    expect(combatPatch(c, 'attack', input)).toBeNull()
    expect(play(c, 'attack', { weapon: 'unarmed' }).equipment).toEqual(c.equipment)
    c.equipment[1].qty = 5
    expect(play(c, 'attack', input).equipment[1].qty).toBe(4)
  })

  it('ricontrolla le munizioni delle copie e degli attacchi con arma leggera', () => {
    const c = withItems(gear('dagger'), gear('hand_crossbow'), gear('bolts', false), gear('arrows', false))
    c.attacks = [{ id: 'myBow', baseWeaponId: 'shortbow', custom: true, ability: 'dex' }]
    const archer = { ...c, hands: { right: 'attacks/myBow', left: null } }
    expect(play(archer, 'attack', { weapon: 'myBow' }).equipment[3].qty).toBe(0)
    const dagger = option(c, 'attack').weapons.find(w => w.light && w.melee)
    const hit = play(c, 'attack', { weapon: dagger.id })
    expect(hit.equipment).toEqual(c.equipment)
    const held = play(hit, 'draw/equipment/item-hand_crossbow')
    expect(option(held, 'light')).toBeUndefined()
    const first = play(held, 'stow/right/equipment/item-dagger')
    const input = { weapon: option(first, 'light').weapons[0].id }
    expect(play(first, 'light', input).equipment[2].qty).toBe(0)
    expect(ammoRecovery(play(first, 'light', input)).used).toBe(1)
    first.equipment[2].qty = 0
    expect(combatPatch(first, 'light', input)).toBeNull()
  })

  it('scala una pozione e annulla insieme quantità, cura e azione bonus', () => {
    const c = withItems(gear('potion_of_healing', true, 2))
    c.hp.current = c.hp.max - 6
    const id = use(c, 'potion_of_healing').id
    expect(combatPatch(c, id, { roll: 11 })).toBeNull()
    const change = combatChange(c, id, { roll: 9 })
    const after = { ...c, ...change.patch }
    expect(after.hp.current).toBe(c.hp.max)
    expect(after.equipment[0].qty).toBe(1)
    expect(combatPatch(after, id)).toBeNull()
    expect({ ...after, ...change.before }).toEqual(c)
    expect(play(c, id, { roll: 4, ally: true }).hp).toEqual(c.hp)
    const next = play(play(after, 'end'), 'next')
    const last = play(next, id)
    expect(last.equipment[0]).toMatchObject({ qty: 0, equipped: false })
    expect(use(last, 'potion_of_healing')).toBeUndefined()
    expect(play(last, 'finish').equipment[0].qty).toBe(0)
    next.equipment[0].qty = 0
    expect(combatPatch(next, id)).toBeNull()
  })

  it('scala la stessa scorta per entrambi gli usi dell’olio, conserva una corda riutilizzabile', () => {
    const c = withItems(gear('oil', true, 2), gear('rope'))
    const oil = menu(c).filter(o => o.item?.ref === 'oil')
    expect(oil).toHaveLength(2)
    for (const { id } of oil) expect(play(c, id).equipment[0].qty).toBe(1)
    expect(play(c, use(c, 'rope').id).equipment).toEqual(c.equipment)
  })

  it('un oggetto che sostituisce un attacco rispetta sia le scorte sia il limite del turno', () => {
    let c = withItems(gear('acid', true, 3), gear('holy_water'))
    const acid = use(c, 'acid').id
    c = play(play(c, acid), acid)
    expect(c.equipment[0].qty).toBe(1)
    expect(combatPatch(c, acid)).toBeNull()
    c = play(play(c, 'action_surge'), acid)
    expect(c.equipment[0]).toMatchObject({ qty: 0, equipped: false })
    expect(combatPatch(c, acid)).toBeNull()
    c = play(c, use(c, 'holy_water').id)
    expect(c.equipment[1].qty).toBe(0)
    expect(combatPatch(c, 'attack', { weapon: 'unarmed' })).toBeNull()
  })

  it('scala una borsa del guaritore ogni dieci utilizzi anche dopo il salvataggio', () => {
    let c = withItems(gear('healers_kit', true, 2))
    for (let i = 20; i > 0; i--) {
      const kit = use(c, 'healers_kit')
      expect(kit.supply.remaining).toBe(i)
      c = normalizeCharacter(play(c, kit.id))
      expect(c.equipment[0].qty).toBe(Math.ceil((i - 1) / 10))
      c = play(play(c, 'end'), 'next')
    }
    expect(use(c, 'healers_kit')).toBeUndefined()
  })
})

describe('Recupero delle munizioni a fine combattimento', () => {
  const archer = (...items) => ({
    ...actor('fighter', 11), attacks: [], equipment: [gear('longbow'), ...items],
  })
  const shoot = (c, ref = 'longbow', hit = true) => {
    const weapon = option(c, 'attack').weapons.find(w => w.reference?.id === ref).id
    return play(c, 'attack', { weapon, hit })
  }
  const next = c => play(play(c, 'end'), 'next')
  const finish = (c, recovery) => play(c, 'finish', { recovery })

  it('conta i tiri di tutti i turni, arrotonda per difetto e chiude una volta sola', () => {
    let c = archer(gear('arrows', false, 7))
    for (let i = 0; i < 7; i++) {
      if (i && i % 3 === 0) c = next(c)
      c = shoot(c, 'longbow', i % 2 === 0)
    }
    c = normalizeCharacter(JSON.parse(JSON.stringify(play(c, 'end'))))
    const before = structuredClone(c)
    expect(ammoRecovery(c)).toMatchObject({ used: 7, limit: 3,
      rows: [{ ref: 'arrows', used: 7, current: 0, suggested: 3 }] })
    const recovered = finish(c, { arrows: 3 })
    expect(recovered.combat).toBeNull()
    expect(recovered.equipment[1]).toMatchObject({ qty: 3, equipped: false })
    expect(c).toEqual(before)
    expect(combatPatch(recovered, 'finish', { recovery: { arrows: 3 } })).toBeNull()
    expect(ammoRecovery(play(recovered, 'start')).used).toBe(0)
    expect(finish(c, { arrows: 1 }).equipment[1].qty).toBe(1)
    expect(play(c, 'finish').equipment[1].qty).toBe(0)
  })

  it('usa la metà del totale e verifica la ripartizione tra tipi diversi', () => {
    let c = archer(gear('arrows', false, 5), gear('light_crossbow'), gear('bolts', false, 2))
    c = play(shoot(c), 'stow/right/equipment/item-longbow')
    c = shoot(play(c, 'draw/equipment/item-light_crossbow'), 'light_crossbow')
    c = play(c, 'stow/right/equipment/item-light_crossbow')
    c = shoot(play(c, 'draw/equipment/item-longbow'))
    c = shoot(next(c))
    const plan = ammoRecovery(c)
    expect(plan).toMatchObject({ used: 4, limit: 2, rows: [
      { ref: 'arrows', used: 3, suggested: 1 }, { ref: 'bolts', used: 1, suggested: 1 },
    ] })
    const split = finish(c, { arrows: 1, bolts: 1 })
    expect(split.equipment.map(i => i.qty)).toEqual([1, 3, 1, 2])
    expect(finish(c, { arrows: 2 }).equipment.map(i => i.qty)).toEqual([1, 4, 1, 1])
    for (const recovery of [{ arrows: 2, bolts: 1 }, { bolts: 2 }, { arrows: 0.5 }, { arrows: -1 },
      { arrows: '1' }, { arrows: NaN }, { arrows: null }, { needles: 1 }, { potion_of_healing: 1 }, null, []]) {
      expect(combatPatch(c, 'finish', { recovery })).toBeNull()
    }
  })

  it('annullare un colpo aggiorna il recupero, senza contare maestrie, pozioni o modifiche allo Zaino', () => {
    const c = archer(gear('arrows', false, 4), gear('potion_of_healing'))
    c.weaponMasteries = ['longbow']
    const potion = menu(c).find(o => o.item?.ref === 'potion_of_healing')
    const first = play(play(shoot(c), 'mastery/slow'), potion.id)
    const change = combatChange(first, 'attack', { weapon: option(first, 'attack').weapons[0].id, hit: false })
    const after = { ...first, ...change.patch }
    expect(ammoRecovery(after).limit).toBe(1)
    expect(canUndoCombat(after, change)).toBe(true)
    expect(ammoRecovery({ ...after, ...change.before })).toMatchObject({ used: 1, limit: 0 })
    after.equipment[1].qty = 8
    expect(finish(after, { arrows: 1 }).equipment.map(i => i.qty)).toEqual([1, 9, 0])
  })

  it('riempie le scorte di origine, anche se vuote o rimosse', () => {
    let c = archer(gear('arrows', false, 3), { ...gear('arrows@#srd'), notes: 'Faretra' })
    c = shoot(next(shoot(shoot(shoot(c)))))
    const result = finish(c, { arrows: 2 })
    expect(result.equipment[2]).toMatchObject({ qty: 1, notes: 'Faretra', ref: 'arrows@#srd' })
    expect(result.equipment[1].qty).toBe(1)
    c.equipment = [c.equipment[0]]
    const restored = finish(c, { arrows: 2 })
    expect(restored.equipment[1]).toMatchObject({ ref: 'arrows', qty: 2, equipped: false })
    expect(option(play(restored, 'start'), 'attack').weapons[0].supply.remaining).toBe(2)
  })

  it.each(['short', 'long'])('un riposo %s applica la scelta insieme alla fine del combattimento', type => {
    const c = shoot(shoot(archer(gear('arrows', false, 2))))
    const patch = restPatch(c, type, { arrows: 1 })
    expect(patch.combat).toBeNull()
    expect(patch.equipment[1].qty).toBe(1)
    expect(restPatch(c, type)).not.toHaveProperty('equipment')
    expect(restPatch(c, type, { arrows: 2 })).toBeNull()
  })

  it('ignora dati obsoleti o non validi e non ricostruisce i consumi dal testo del registro', () => {
    const combat = { turn: 1, log: [{ id: 'attack', detail: 'Frecce 5 → 0' }] }
    const c = archer(gear('arrows', false))
    for (const ammoSpent of [undefined, {}, [null, { ref: 'arrows', id: 'a', used: -1 },
      { ref: 'acid', id: 'b', used: 2 }, { ref: 'arrows', id: 'a', used: 1.5 }]]) {
      const restored = normalizeCharacter({ ...c, combat: { ...combat, ammoSpent } })
      expect(ammoRecovery(restored)).toEqual({ used: 0, limit: 0, rows: [] })
      expect(shoot(restored).equipment[1].qty).toBe(0)
    }
  })
})

describe('Armi con la proprietà Lancio', () => {
  const armed = (...equipment) => ({ ...actor('fighter', 11), attacks: [], equipment,
    weaponMasteries: equipment.map(item => item.ref).filter(Boolean) })
  const strike = (c, ref, mode = 'throw', hit = true) => ({
    weapon: option(c, 'attack').weapons.find(w => w.reference?.id === ref).id, mode, hit,
    landingFeet: mode === 'throw' ? 5 : undefined,
  })

  it.each(['dagger', 'javelin', 'handaxe', 'light_hammer', 'spear', 'trident'])(
    '%s resta nello Zaino in mischia, si scala anche quando il lancio manca', ref => {
      const c = armed(gear(ref))
      const melee = play(c, 'attack', strike(c, ref, 'melee'))
      expect(melee.combat.canSweep).toBe(true)
      expect(melee.combat.log.at(-1).mode).toBe('melee')
      expect(melee.equipment).toEqual(c.equipment)
      expect(combatRecovery(melee)).toEqual([])
      const input = strike(c, ref, 'throw', false)
      expect(combatPatch(c, 'opportunity', input)).toBeNull()
      const change = combatChange(melee, 'attack', input)
      const after = { ...melee, ...change.patch }
      expect(after.combat.log.at(-1)).toMatchObject({ mode: 'throw', hit: false })
      expect(after.equipment[0]).toMatchObject({ qty: 0, equipped: false })
      expect(option(after, 'opportunity').weapons).toEqual([])
      expect(combatPatch(after, 'attack', input)).toBeNull()
      expect(combatPatch(after, 'attack', { ...input, mode: 'melee' })).toBeNull()
      expect(ammoRecovery(after).used).toBe(0)
      expect(canUndoCombat(after, change)).toBe(true)
      expect({ ...after, ...change.before }).toEqual(melee)
      const recovered = play(after, 'finish', { recovery: { ['weapon/' + ref]: 1 } })
      expect(recovered.equipment[0].qty).toBe(1)
      expect(play(after, 'finish').equipment[0].qty).toBe(0)
    })

  it('il dardo consente solo il lancio e un’arma priva della proprietà non si lancia', () => {
    const c = armed(gear('dart'), gear('longsword'))
    const dart = option(c, 'attack').weapons[0]
    expect(dart).toMatchObject({ melee: false, throwing: { range: '6 m / 18 m' } })
    expect(combatPatch(c, 'attack', strike(c, 'dart', 'melee'))).toBeNull()
    expect(combatPatch(c, 'attack', strike(c, 'longsword'))).toBeNull()
    expect(combatPatch(c, 'attack', strike(c, 'dart', 'unknown'))).toBeNull()
    const hit = play(c, 'attack', { weapon: dart.id, hit: true })
    expect(hit.equipment[0].qty).toBe(0)
    expect(option(hit, 'mastery/vex')).toBeTruthy()
  })

  it('l’ultimo giavellotto attiva Lentezza e Signore delle tattiche anche dopo il salvataggio', () => {
    const c = armed(gear('javelin'))
    c.featureChoices.style = ['thrown_weapon_fighting']
    expect(option(c, 'attack').weapons[0].throwing).toMatchObject({ bonus: 2, range: '9 m / 36 m' })
    const hit = normalizeCharacter(play(c, 'attack', strike(c, 'javelin')))
    expect(hit.combat).toMatchObject({ strike: { thrown: true }, canSweep: false })
    expect(option(hit, 'mastery/push')).toBeTruthy()
    expect(play(hit, 'mastery/slow').combat.thrownWeapons[0].used).toBe(1)
  })

  it.each(['nick', 'light'])('due pugnali si possono lanciare in sequenza con %s', id => {
    const c = armed(gear('dagger', true, 2))
    const input = strike(c, 'dagger')
    const first = normalizeCharacter(play(c, 'attack', input))
    expect(first.equipment[0].qty).toBe(1)
    const second = play(first, id, input)
    expect(second.equipment[0].qty).toBe(0)
    expect(second.combat).toMatchObject({ extra: true, bonus: id === 'light', attacks: 2 })
    expect(play(second, 'finish', { recovery: { 'weapon/dagger': 1 } }).equipment[0].qty).toBe(1)
  })

  it('il pugnale lanciato abilita Graffio con la seconda arma, senza consumarla in mischia', () => {
    const c = armed(gear('dagger'), gear('shortsword'))
    const hit = play(c, 'attack', strike(c, 'dagger'))
    const extra = play(hit, 'nick', strike(hit, 'shortsword', 'melee'))
    expect(extra.equipment[1].qty).toBe(1)
    expect(extra.combat.thrownWeapons).toHaveLength(1)
  })

  it('raccoglie e rilancia lo stesso pugnale con Attacco extra senza duplicarlo', () => {
    const c = armed(gear('dagger'))
    const input = strike(c, 'dagger', 'throw', false)
    const id = 'pickup/weapon/dagger'
    expect(combatPatch(c, id)).toBeNull()
    const thrown = play(c, 'attack', input)
    expect(option(thrown, id)).toMatchObject({ group: 'followUp', cost: 'free', pickup: { used: 1, current: 0 } })
    const change = combatChange(thrown, id)
    const picked = { ...thrown, ...change.patch }
    expect(picked.equipment).toEqual(c.equipment)
    expect(picked.combat).toMatchObject({ attacks: 2, action: true, bonus: false, reaction: false })
    expect(picked.combat.log.at(-1)).toMatchObject({ id: 'pickup', detail: '0 → 1' })
    expect(hasRecovery(picked.combat)).toBe(false)
    expect(combatPatch(picked, id)).toBeNull()
    expect(option(picked, 'light')).toBeUndefined()
    expect(option(picked, 'nick')).toBeUndefined()
    expect(canUndoCombat(picked, change)).toBe(true)
    expect({ ...picked, ...change.before }).toEqual(thrown)
    const again = play(normalizeCharacter(picked), 'attack', input)
    expect(again.combat.attacks).toBe(1)
    expect(again.equipment[0].qty).toBe(0)
    expect(combatRecovery(again)).toMatchObject([{ used: 1, limit: 1 }])
    expect(combatPatch(again, 'finish', { recovery: { 'weapon/dagger': 2 } })).toBeNull()
    expect(play(again, 'finish', { recovery: { 'weapon/dagger': 1 } }).equipment[0].qty).toBe(1)
  })

  it('raccoglie una copia alla volta, conserva le maestrie e limita il recupero finale anche al riposo', () => {
    let c = armed(gear('javelin', true, 2), gear('shortbow'), gear('arrows', false, 2))
    c.hands = { right: 'equipment/item-shortbow', left: null }
    const shot = { weapon: option(c, 'attack').weapons.find(w => w.supply).id }
    c = play(play(c, 'attack', shot), 'attack', shot)
    expect(combatPatch(c, 'pickup/weapon/arrows')).toBeNull()
    c = play(c, 'stow/right/equipment/item-shortbow')
    const input = strike(c, 'javelin')
    c = play(play(play(c, 'attack', input), 'end'), 'next')
    c = play(c, 'attack', input)
    c = play(c, 'pickup/weapon/javelin')
    expect(option(c, 'mastery/slow')).toBeTruthy()
    expect(c.equipment[0]).toMatchObject({ qty: 1, equipped: true })
    expect(combatRecovery(c)).toMatchObject([
      { weapons: false, used: 2, limit: 1 }, { weapons: true, used: 1, rows: [{ current: 1, suggested: 1 }] },
    ])
    expect(restPatch(c, 'short', { 'weapon/javelin': 2 })).toBeNull()
    expect(restPatch(c, 'short', { 'weapon/javelin': 1, arrows: 1 }).equipment.map(i => i.qty)).toEqual([2, 1, 1])
  })

  it('ripristina la scorta giusta e consente Graffio con due pugnali distinti', () => {
    let c = armed(gear('dagger', false, 3), { ...gear('dagger'), id: 'a' }, { ...gear('dagger'), id: 'b' })
    const input = strike(c, 'dagger')
    c = play(play(c, 'attack', input), 'attack', input)
    c = play(c, 'pickup/weapon/dagger')
    expect(c.equipment.map(i => [i.qty, i.equipped])).toEqual([[3, false], [1, true], [0, false]])
    expect(c.combat.thrownWeapons).toMatchObject([{ id: 'b', used: 1 }])
    expect(play(c, 'nick', input).equipment.map(i => i.qty)).toEqual([3, 0, 0])
    expect(play(c, 'finish', { recovery: { 'weapon/dagger': 1 } }).equipment.map(i => i.qty)).toEqual([3, 1, 1])
  })

  it('se la scorta vuota è stata rimossa, raccoglie solo l’arma lanciata e lascia riposte le altre', () => {
    const stored = { ...gear('javelin', false, 3), id: 'stored' }
    const c = armed(gear('javelin'), stored)
    const thrown = play(c, 'attack', strike(c, 'javelin'))
    const picked = play({ ...thrown, equipment: [stored] }, 'pickup/weapon/javelin')
    expect(picked.equipment[0]).toEqual(stored)
    expect(picked.equipment[1]).toMatchObject({ id: 'item-javelin', qty: 1, equipped: true })
    expect(option(picked, 'attack').weapons[0].qty).toBe(1)
    expect(hasRecovery(picked.combat)).toBe(false)
  })

  it('rispetta il turno, l’interazione gratuita e il costo esplicito delle raccolte successive', () => {
    const id = 'pickup/weapon/javelin'
    let c = armed(gear('javelin', true, 3))
    const input = strike(c, 'javelin')
    for (let i = 0; i < 3; i++) c = play(c, 'attack', input)
    c = play(c, 'end')
    expect(combatPatch(c, id)).toBeNull()
    c = play(c, 'next')
    expect(combatPatch({ ...c, conditions: ['incapacitated'] }, id)).toBeNull()
    expect(option(c, id)).toMatchObject({ group: 'special', timing: 'interaction' })
    c = normalizeCharacter(play(c, id))
    expect(option(c, id)).toMatchObject({ cost: 'action', timing: 'action' })
    expect(combatPatch(c, id)).toBeNull()
    const used = play(c, id, { payment: 'use' })
    expect(used.combat).toMatchObject({ action: true, attacks: 0 })
    expect(combatPatch(used, id, { payment: 'use' })).toBeNull()
    expect(option(play(play(used, 'end'), 'next'), id).timing).toBe('interaction')
    const started = normalizeCharacter(play(c, id, { payment: 'attack' }))
    expect(started.combat).toMatchObject({ action: true, attacks: 3, pickedUpBefore: true })
    expect(combatPatch(started, id)).toBeNull()
    const thrown = play(started, 'attack', input)
    expect(option(thrown, id).timing).toBe('before')
    const next = play(thrown, id)
    expect(next.combat.attacks).toBe(2)
    expect(combatPatch(next, id)).toBeNull()
  })

  it('raccogliere dopo l’ultimo colpo non concede un attacco aggiuntivo', () => {
    const c = { ...actor(), attacks: [], equipment: [gear('dagger')] }
    const input = strike(c, 'dagger')
    const thrown = play(c, 'attack', input)
    const moved = play(thrown, 'move', { feet: 5 })
    const picked = play(moved, 'pickup/weapon/dagger')
    expect(picked.combat.interactionUsed).toBe(true)
    expect(combatPatch(picked, 'attack', input)).toBeNull()
    expect(play(play(picked, 'action_surge'), 'attack', input).equipment[0].qty).toBe(0)
  })

  it('separa armi e munizioni nello stesso recupero fra più turni, con scorte multiple', () => {
    let c = armed(gear('javelin', false, 3), { ...gear('javelin'), id: 'one' },
      { ...gear('javelin'), id: 'two' }, gear('dagger'), gear('shortbow'), gear('arrows', false, 2))
    const javelin = strike(c, 'javelin')
    c = play(play(c, 'attack', javelin), 'attack', javelin)
    c = play(c, 'attack', strike(c, 'dagger'))
    c = normalizeCharacter(play(play(c, 'end'), 'next'))
    expect(c.combat.thrownLight).toEqual([])
    c = play(c, 'draw/equipment/item-shortbow')
    const bow = option(c, 'attack').weapons[0].id
    c = play(play(c, 'attack', { weapon: bow }), 'attack', { weapon: bow })
    expect(combatRecovery(c)).toMatchObject([
      { weapons: false, used: 2, limit: 1 }, { weapons: true, used: 3, limit: 3 },
    ])
    for (const recovery of [{ 'weapon/javelin': 3 }, { 'weapon/dagger': 2 }, { 'weapon/spear': 1 },
      { arrows: 2 }, { 'weapon/dagger': -1 }, { 'weapon/dagger': 0.5 }]) {
      expect(combatPatch(c, 'finish', { recovery })).toBeNull()
    }
    const recovery = { arrows: 1, 'weapon/javelin': 2, 'weapon/dagger': 0 }
    const result = play(c, 'finish', { recovery })
    expect(result.equipment.map(i => i.qty)).toEqual([3, 1, 1, 0, 1, 1])
    expect(restPatch(c, 'short', recovery).equipment).toEqual(result.equipment)
    expect(combatRecovery(play(result, 'start'))).toEqual([])
  })

  it('tiene separate le copie personali e registra un attacco senza oggetto solo alla conferma', () => {
    const c = armed({ id: 'myBlade', custom: true, equipped: true, name: 'Lama', qty: 1 })
    c.attacks = [{ id: 'custom', name: 'Lama', custom: true, ability: 'dex', baseWeaponId: 'dagger', equipmentId: 'myBlade' },
      { id: 'solo', name: 'Lama', custom: true, ability: 'dex', properties: 'Lancio' }]
    expect(option(c, 'attack').weapons[1].throwing.standalone).toBe(true)
    expect(c.equipment).toHaveLength(1)
    const hit = play(c, 'attack', { weapon: 'custom', mode: 'throw', landingFeet: 5 })
    const last = normalizeCharacter(play(hit, 'attack', { weapon: 'solo', mode: 'throw', landingFeet: 5 }))
    expect(last.attacks[1].equipmentId).toBe(last.equipment[1].id)
    expect(option(last, 'attack').weapons).toEqual([])
    expect(combatRecovery(last)[0].rows).toHaveLength(2)
    expect(play(last, 'finish', { recovery: { 'item/myBlade': 1 } }).equipment.map(i => i.qty)).toEqual([1, 0])
    const picked = play(last, 'pickup/item/' + last.equipment[1].id)
    expect(picked.equipment.map(i => i.qty)).toEqual([0, 1])
    expect(option(picked, 'attack').weapons.map(w => w.id)).toEqual(['solo'])
    expect(combatRecovery(picked)[0].rows.map(row => row.ref)).toEqual(['item/myBlade'])
    const missing = play({ ...picked, equipment: picked.equipment.slice(1) }, 'pickup/item/myBlade')
    expect(missing.equipment[1]).toMatchObject({ id: 'myBlade', custom: true, equipped: true, qty: 1 })
    expect(play(missing, 'attack', { weapon: 'custom', mode: 'throw' }).equipment[1].qty).toBe(0)
  })
})

describe('Azioni e attacchi del guerriero', () => {
  it.each([[4, 1], [5, 2], [11, 3], [17, 3], [20, 4]])('livello %i, %i attacchi per azione', (level, count) => {
    let c = actor('fighter', level)
    expect(combatOptions(c)).toMatchObject({ actions: 1, attacksPerAction: count })
    c = play(c, 'attack', { weapon: 'unarmed' })
    expect(combatOptions(c).actions).toBe(0)
    expect(combatPatch(c, 'dodge')).toBeNull()
    c = play(c, 'action_surge')
    expect(combatOptions(c).actions).toBe(1)
    expect(combatPatch(c, 'action_surge')).toBeNull()
    for (let i = 1; i < count * 2; i++) {
      c = normalizeCharacter(play(c, 'attack', { weapon: 'unarmed' }))
      expect(combatOptions(c).actions).toBe(i < count ? 1 : 0)
    }
    expect(c.combat).toMatchObject({ bonus: false, reaction: false, attacks: 0 })
    expect(combatPatch(c, 'attack', { weapon: 'unarmed' })).toBeNull()
    c = play(play(c, 'end'), 'next')
    expect(combatOptions(c).pools.action_surge.remaining).toBe(level >= 17 ? 1 : 0)
  })

  it('riprende un vecchio turno salvato con Attacco extra anche nella seconda azione', () => {
    const saved = play(actor('fighter', 11), 'action_surge')
    saved.singleAttackSurge = true
    saved.combat.attackStarted = true
    saved.combat.surgeUsed = true
    let c = normalizeCharacter(saved)
    expect(c).not.toHaveProperty('singleAttackSurge')
    expect(c.combat).not.toHaveProperty('attackStarted')
    expect(combatOptions(c)).toMatchObject({ actions: 1, attackCount: 3 })
    for (let i = 0; i < 3; i++) c = play(c, 'attack', { weapon: 'unarmed' })
    expect(combatPatch(c, 'attack', { weapon: 'unarmed' })).toBeNull()
  })

  it('Azione impetuosa offre una sola azione anche con Scatto', () => {
    let c = play(actor('fighter', 11), 'action_surge')
    expect(combatOptions(c).actions).toBe(2)
    c = play(c, 'dash')
    expect(combatOptions(c)).toMatchObject({ actions: 1, attackCount: 3 })
    for (let i = 0; i < 3; i++) c = play(c, 'attack', { weapon: 'unarmed' })
    expect(combatPatch(c, 'dash')).toBeNull()
    expect(combatPatch(c, 'attack', { weapon: 'unarmed' })).toBeNull()
  })

  it('Signore delle tattiche sostituisce la maestria solo per questo colpo', () => {
    const c = { ...actor('fighter', 11), attacks: [], weaponMasteries: ['longbow'],
      equipment: [gear('longbow'), gear('arrows', false, 2)] }
    const input = { weapon: option(c, 'attack').weapons[0].id, hit: true }
    const result = play(c, 'attack', input)
    expect(menu(result).filter(o => o.mastery).map(o => o.mastery).sort()).toEqual(['push', 'sap', 'slow'])
    const pushed = play(result, 'mastery/push')
    expect(combatPatch(pushed, 'mastery/slow')).toBeNull()
    expect(option(play(pushed, 'attack', input), 'mastery/slow')).toBeTruthy()
  })

  it('sostituire Graffio lascia la seconda arma come azione bonus', () => {
    const c = { ...actor('fighter', 11), attacks: [], weaponMasteries: ['scimitar'],
      equipment: ['scimitar', 'shortsword'].map(ref => ({ id: ref, ref, equipped: true })) }
    const input = { weapon: option(c, 'attack').weapons[0].id, hit: true }
    const hit = normalizeCharacter(play(c, 'attack', input))
    expect(option(hit, 'nick')).toBeTruthy()
    const pushed = play(hit, 'mastery/push')
    expect(option(pushed, 'nick')).toBeUndefined()
    expect(option(pushed, 'light')).toBeTruthy()
    expect(option(play(pushed, 'attack', input), 'nick')).toBeTruthy()
  })

  it('Ricarica limita una balestra per azione, senza perdere gli attacchi restanti', () => {
    const c = { ...actor('fighter', 5), attacks: [], equipment: [gear('light_crossbow'), gear('bolts', false, 2)] }
    const weapon = option(c, 'attack').weapons[0].id
    const first = normalizeCharacter(play(c, 'attack', { weapon }))
    expect(combatPatch(first, 'attack', { weapon })).toBeNull()
    const second = play(first, 'attack', { weapon: 'unarmed' })
    expect(play(play(second, 'action_surge'), 'attack', { weapon }).combat.attacks).toBe(1)
  })
})
