import { describe, it, expect } from 'vitest'
import { distanceTextToFeet, distanceToFeet, formatDistance, feetToDistanceNumber } from '../src/lib/distance.js'

describe('distanze (5 ft = 1,5 m come nel manuale)', () => {
  it('converte piedi e miglia in metri in modo coerente', () => {
    expect(formatDistance(5, 'm')).toBe('1.5 m')
    expect(formatDistance(30, 'm')).toBe('9 m')
    expect(formatDistance('60 ft', 'm')).toBe('18 m')
    expect(formatDistance('1 mile', 'm')).toBe('1584 m')
  })
  it('riporta in piedi le distanze scritte in metri senza toccare il testo libero', () => {
    expect(distanceTextToFeet('18 metri')).toBe('60 ft')
    expect(distanceTextToFeet('cono di 4,5 metri')).toBe('cono di 15 ft')
    expect(distanceTextToFeet('Contatto')).toBe('Contatto')
    expect(distanceTextToFeet('')).toBe('')
  })
  it('ignora input vuoti o non numerici invece di trasformarli in zero', () => {
    expect(distanceToFeet('', 'm')).toBeNull()
    expect(distanceToFeet('abc', 'm')).toBeNull()
    expect(distanceToFeet('0', 'm')).toBe(0)
  })
  it('dà un numero puro per i campi di input, coerente con distanceToFeet', () => {
    expect(feetToDistanceNumber(30, 'm')).toBe(9)
    expect(feetToDistanceNumber(25, 'm')).toBe(7.5)
    expect(feetToDistanceNumber(30, 'ft')).toBe(30)
    expect(feetToDistanceNumber(undefined, 'm')).toBe('')
    expect(distanceToFeet(feetToDistanceNumber(30, 'm'), 'm')).toBeCloseTo(30)
  })
})
