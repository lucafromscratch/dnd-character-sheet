import { z } from 'zod'
import attribution from '../../public/ATTRIBUTION.txt?raw'
import { impassable, normalizeGrid, terrain, validCell } from './battleGrid.js'
import { validCreature } from './creatures.js'
import { footprint } from './encounter.js'
import { addMasterCopies, masterLibrary } from './mapLibrary.js'
import { armorProfileSchema, armorSchema, validArmor, validOutfit } from './tableArmor.js'
import { handlingSchema, weaponSchema } from './tableWeapon.js'
import { saveSchema } from './tableLife.js'

const format = 'dnd-master-backup'
const version = 1
const id = z.string().min(1)
const count = z.int().nonnegative()
const record = z.looseObject({})
const grid = z.object({
  name: z.string().max(80).optional(), size: count, height: count.optional(), actor: count,
  tiles: z.record(z.string(), z.enum(terrain)), background: record.optional(),
}).transform((input, ctx) => {
  const clean = normalizeGrid(input)
  // Normalization alone would silently drop a damaged raster or terrain.
  if (!clean || (input.background && !clean.background) ||
      Object.keys(clean.tiles).length !== Object.keys(input.tiles).length) {
    ctx.addIssue({ code: 'custom', message: 'Invalid map' })
    return z.NEVER
  }
  return clean
})

// A restored pawn keeps its combat statistics but cannot write back to a
// sheet on either device. Discard these fields both on export and on import.
function detached({ binding, sheetId, ...profile }) {
  return profile
}

const item = z.looseObject({
  name: id, qty: count, kind: z.enum(['weapon', 'shield', 'armor', 'object', 'ammo']),
  ref: id.optional(), counter: count.optional(), weapon: count.optional(),
  armor: armorSchema.optional(), spec: weaponSchema.optional(),
  personal: z.object({ mod: z.int(), hit: z.int(), physical: z.boolean() }).optional(),
}).refine(validArmor)

// Unlike a new player proposal, a saved encounter also contains custom spells,
// time-limited effects, spent resources, equipment transfers and pending actions.
const creature = z.looseObject({
  name: id, notes: z.string().optional(), attacks: z.array(z.looseObject({ name: id, damage: id })),
  spells: z.array(z.looseObject({ name: id, key: z.string(), custom: record.nullish() })).optional(),
  effects: z.array(z.looseObject({ key: id, resists: z.array(id).optional() })).optional(), focus: record.nullish(),
  resistances: z.array(id).optional(), vulnerabilities: z.array(id).optional(),
  immunities: z.array(id).optional(), conditionImmunities: z.array(id).optional(),
  saves: z.record(z.string(), z.int()).optional(), deathSaves: saveSchema.optional(),
  counters: z.array(z.looseObject({ name: id, total: count, remaining: count })
    .refine(c => c.remaining <= c.total)).optional(),
  training: z.looseObject({ index: count, moves: z.array(z.looseObject({ id })) }).nullish(),
  changing: z.looseObject({ slot: count, remaining: count, total: count, don: z.boolean() }).nullish(),
  armorProfile: armorProfileSchema.optional(), handling: handlingSchema.optional(),
  load: z.array(item).optional(), grip: z.object({ right: count.nullable(), left: count.nullable() }).optional(),
}).refine(p => validCreature(p) && validOutfit(p) &&
  (!p.training || p.counters?.[p.training.index]) &&
  (!p.changing || p.load?.[p.changing.slot]?.kind === 'armor') &&
  Object.values(p.grip ?? {}).every(slot => slot == null || p.load?.[slot]) &&
  (p.load ?? []).every(o => o.counter == null || p.counters?.[o.counter]))
  .transform(detached)

const participant = z.looseObject({
  id, cell: count.nullable(), initiative: z.int().nullable(), roll: z.array(z.int()).optional(),
}).pipe(creature)

const result = z.looseObject({
  details: z.array(z.looseObject({ type: id, modifiers: z.array(id) })).optional(),
})
const report = z.looseObject({ rows: z.array(result) })
const prompt = z.looseObject({
  id, source: id, trigger: id, options: z.array(z.looseObject({ key: id })).min(1),
  resume: z.looseObject({
    type: z.enum(['done', 'walk', 'strike', 'spell', 'cast', 'reactionSpell', 'guardian', 'revival']).optional(),
    ignored: z.array(id).optional(), ids: z.array(id).optional(), seen: z.array(id).optional(),
    result: report.optional(), results: z.array(result).optional(),
    steps: z.array(z.object({ cell: count, cost: count })).optional(),
  }),
}).refine(({ trigger, resume }) => {
  if (trigger === 'gift') return !!resume.id && !!resume.target && Number.isInteger(resume.slot)
  switch (resume.type) {
    case 'walk': return !!(resume.steps?.length && resume.ignored && resume.results)
    case 'spell': return !!(resume.result && resume.rule && resume.ids && resume.seen)
    case 'cast': return Array.isArray(resume.command?.cells)
    case 'reactionSpell': return !!resume.parent?.resume
    case 'strike': return !!resume.target && Number.isInteger(resume.attack)
    case 'guardian': return !!resume.source
    case 'revival': return !!resume.key
    case 'done': return true
    default: return false
  }
})

const encounter = z.looseObject({
  name: id, grid, participants: z.array(participant), activeId: id.nullable(), round: count,
  acted: z.array(id), finished: z.boolean(), spent: count,
  ground: z.array(z.looseObject({ id, owner: id, cell: count, slot: count, name: id })).optional(),
  zones: z.array(z.looseObject({ key: id, cells: z.array(count) })).optional(),
  interrupt: prompt.nullish(), reductionUsed: z.array(id).optional(),
  lastPower: report.nullish(), lastStrike: result.nullish(),
  checks: z.array(record).optional(), reactionLog: z.array(result).optional(),
  tradeResult: z.looseObject({ gift: record }).nullish(),
}).refine(s => {
  const pawns = new Map(s.participants.map(p => [p.id, p]))
  if (!s.name.trim() || pawns.size !== s.participants.length || !s.acted.every(key => pawns.has(key))) return false
  if (s.round ? !pawns.has(s.activeId) : s.activeId !== null) return false
  const pending = s.interrupt
  if (pending && (!pawns.has(pending.id) || !pawns.has(pending.source))) return false
  if (pending?.resume.steps?.some(step => !validCell(s.grid, step.cell))) return false
  const occupied = new Set()
  for (const p of s.participants) {
    if (p.cell == null) continue
    const cells = footprint(s.grid, p)
    if (!cells.length || cells.some(i => impassable(s.grid.tiles[i]))) return false
    // A reaction can pause movement while the active pawn is crossing an ally.
    if (p.id === s.activeId && pending?.resume.type === 'walk') continue
    if (cells.some(i => occupied.has(i))) return false
    for (const cell of cells) occupied.add(cell)
  }
  return (s.zones ?? []).every(zone => zone.cells.every(i => validCell(s.grid, i))) &&
    (s.ground ?? []).every(o => validCell(s.grid, o.cell) && pawns.get(o.owner)?.load?.[o.slot])
})

const records = shape => z.array(z.object({ updatedAt: count, ...shape }))
const backup = z.object({
  format: z.literal(format), version: z.literal(version), exportedAt: z.iso.datetime(), srdAttribution: z.string().optional(),
  maps: records({ grid: grid.refine(g => !!g.name?.trim()) }),
  monsters: records({ creature }), encounters: records({ encounter }),
})

export async function exportMasterBackup() {
  const [maps, encounters, monsters] = await masterLibrary()
  return {
    format, version, exportedAt: new Date().toISOString(), srdAttribution: attribution.trim(),
    maps: maps.map(({ updatedAt, grid }) => ({ updatedAt, grid })),
    monsters: monsters.map(({ updatedAt, creature }) => ({ updatedAt, creature: detached(creature) })),
    encounters: encounters.map(({ updatedAt, encounter }) => ({ updatedAt,
      encounter: { ...encounter, participants: encounter.participants.map(detached) } })),
  }
}

export async function restoreMasterBackup(input, confirm = () => true) {
  // Validate every record before opening the single write transaction.
  const data = backup.parse(input)
  const counts = { maps: data.maps.length, monsters: data.monsters.length, encounters: data.encounters.length }
  if (!await confirm(counts)) return false
  await addMasterCopies(data)
  return true
}
