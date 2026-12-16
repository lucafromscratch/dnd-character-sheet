import { describe, expect, it } from 'vitest'
import {
  getCharacterResourceAvailability,
  getCharacterResourceDefinitions,
} from '../src/lib/resources.js'
import { normalizeUses } from '../src/lib/resourceDefinitions.js'

describe('resource definitions', () => {
  it('crea una risorsa fissa e produce la disponibilità senza modificarne lo stato', () => {
    const character = {
      features: [{
        id: 'arcane_recovery',
        source: 'class:wizard',
      }],
      resources: {},
    }

    expect(getCharacterResourceDefinitions(character)).toEqual([{
      id: 'arcane_recovery',
      name: 'Recupero arcano',
      max: 1,
      recovery: 'long',
      source: 'class:wizard',
    }])
    expect(getCharacterResourceAvailability(character)).toEqual([{
      resourceId: 'arcane_recovery',
      maxUses: 1,
      currentUses: 1,
      source: 'class:wizard',
    }])
    expect(character.resources).toEqual({})
  })

  it('mantiene distinte le fonti che concedono la stessa risorsa', () => {
    const character = {
      features: [
        {
          id: 'arcane_recovery',
          resourceId: 'intuizione',
          source: 'class:fighter',
        },
        {
          id: 'arcane_recovery',
          resourceId: 'intuizione',
          source: 'feat:fortuna',
        },
      ],
      resources: { intuizione: { used: 1 } },
    }

    expect(getCharacterResourceAvailability(character)).toEqual([
      { resourceId: 'intuizione', maxUses: 1, currentUses: 0, source: 'class:fighter' },
      { resourceId: 'intuizione', maxUses: 1, currentUses: 0, source: 'feat:fortuna' },
    ])
  })

  it('gestisce i grant di classi diverse con la stessa definizione', () => {
    const character = {
      features: [
        { id: 'action_surge', source: 'class:fighter' },
        {
          id: 'arcane_recovery',
          source: 'class:wizard',
        },
      ],
    }
    const definitions = getCharacterResourceDefinitions(character)

    expect(definitions.map(({ max, recovery, source }) => ({ max, recovery, source }))).toEqual([
      { max: 1, recovery: 'short', source: 'class:fighter' },
      { max: 1, recovery: 'long', source: 'class:wizard' },
    ])
  })

  it('accetta un massimo fisso dei talenti con source esplicita', () => {
    const diagnostics = []
    const definition = normalizeUses(
      { max: 3, recovery: 'long' },
      { id: 'fortuna', name: 'Fortuna', source: 'feat:lucky' },
      (event) => diagnostics.push(event),
    )

    expect(definition).toEqual({
      id: 'fortuna',
      name: 'Fortuna',
      max: 3,
      recovery: 'long',
      source: 'feat:lucky',
    })
    expect(diagnostics).toContainEqual(expect.objectContaining({
      phase: 'resource-definition',
      status: 'normalized',
      context: expect.objectContaining({ source: 'feat:lucky' }),
    }))
  })

  it('non inventa un massimo quando la risorsa dipende da scaling non supportato', () => {
    const diagnostics = []
    const definition = normalizeUses(
      { column: 'rage', recharge: 'long' },
      { id: 'rage', name: 'Ira', source: 'class:barbarian' },
      (event) => diagnostics.push(event),
    )

    expect(definition).toBeNull()
    expect(diagnostics).toContainEqual(expect.objectContaining({
      phase: 'resource-definition',
      status: 'ignored',
      reason: 'resource_scaling_unsupported',
      context: expect.objectContaining({ source: 'class:barbarian' }),
    }))
  })

  it('mantiene il massimo fisso ma diagnostica lo scaling non ancora risolto', () => {
    const diagnostics = []
    const definition = normalizeUses(
      { base: 1, byLevel: { 17: 2 }, recharge: 'short' },
      { id: 'action_surge', source: 'class:fighter' },
      (event) => diagnostics.push(event),
    )

    expect(definition).toMatchObject({ max: 1, source: 'class:fighter' })
    expect(diagnostics).toContainEqual(expect.objectContaining({
      reason: 'resource_scaling_unsupported',
      context: expect.objectContaining({ source: 'class:fighter' }),
    }))
  })

  it('segnala esplicitamente una concessione priva della fonte', () => {
    const diagnostics = []
    const definition = normalizeUses(
      { max: 1, recovery: 'long' },
      { id: 'risorsa_senza_fonte' },
      (event) => diagnostics.push(event),
    )

    expect(definition).toBeNull()
    expect(diagnostics).toContainEqual(expect.objectContaining({
      reason: 'missing_resource_source',
      context: expect.objectContaining({ source: null, resourceId: 'risorsa_senza_fonte' }),
    }))
  })
})
