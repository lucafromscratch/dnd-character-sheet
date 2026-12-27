import { expect, it } from 'vitest'
import { gnome } from './forestGnome.js'
import { fromSheet } from '../../src/lib/creatures.js'
import { publicProfile } from '../../src/lib/liveTable.js'
import { superiority } from '../../src/lib/combatTechniques.js'

it('il tavolo usa le manovre selezionate e lo stesso contatore dei dadi del personaggio', () => {
  const c = gnome()
  c.featureChoices[superiority] = ['trip_attack', 'precision_attack', 'menacing_attack']
  const profile = publicProfile(fromSheet(c))
  expect(profile.training.die).toBe(8)
  expect(profile.training.moves.map(m => m.id).sort()).toEqual([...c.featureChoices[superiority]].sort())
  expect(profile.counters[profile.training.index]).toMatchObject({ remaining: 4, total: 4 })
  expect(profile.training.moves[0]).not.toHaveProperty('description')
})
