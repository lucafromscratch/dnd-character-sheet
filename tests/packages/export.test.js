import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { root, readJson } from '../../scripts/pack-files.mjs'
import { composeCatalog } from '../../src/lib/data/composeCatalog.js'

const run = (...args) => spawnSync(process.execPath, [join(root, 'scripts/data-pack.mjs'), ...args], { encoding: 'utf8' })

describe('esportazione SRD', () => {
  let directory, file, pack
  beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'dnd-pack-'))
    file = join(directory, 'test.dndpack.json')
    const result = run('build', file)
    expect(result.status, result.stderr).toBe(0)
    pack = readJson(file)
  })
  afterAll(() => {
    if (directory) rmSync(directory, { recursive: true, force: true })
  })

  it('ricostruisce tutti i JSON originali, comprese le sequenze e gli alias separati', () => {
    const source = join(root, 'src/data')
    const files = readdirSync(source).filter(name => name.endsWith('.json'))
    const expected = Object.fromEntries(files.map(name => [name.slice(0, -5), readJson(join(source, name))]))
    const catalog = composeCatalog({}, [pack])
    expect(catalog).not.toHaveProperty('legacyIds')
    expect({ ...catalog, ...pack.compatibility }).toStrictEqual(expected)
    expect(pack.manifest.id).toBe('srd-5-2-1-it')
    expect(pack.manifest.attribution).toBe(readFileSync(join(root, 'public/ATTRIBUTION.txt'), 'utf8').trim())
    expect(run('validate', file).status).toBe(0)
  })

  it('ripristina anche l’ordine a partire da una base ridotta e sostituisce le regole', () => {
    const subset = {
      subclasses: pack.data.subclasses.slice(-1),
      rules: { ...pack.data.rules, xpByLevel: Array(20).fill(0) },
      referenceSections: structuredClone(pack.data.referenceSections),
    }
    subset.referenceSections.class.classDescriptions = { altro: 'Test' }
    expect(composeCatalog(subset, [pack])).toStrictEqual(pack.data)
  })

  it('rifiuta un riferimento spezzato nella progressione di classe', () => {
    const broken = structuredClone(pack)
    broken.data.classes[0].levels[0].features.push('assente')
    expect(() => composeCatalog({}, [broken])).toThrow(/levels\/1.*features\/assente/)
  })

  it('verifica la variante del talento concesso da un background', () => {
    const broken = structuredClone(pack)
    broken.data.backgrounds[0].featChoice = 'assente'
    expect(() => composeCatalog({}, [broken])).toThrow(/variante assente/)
  })

  it('è ripetibile, non sovrascrive file diversi e segnala JSON corrotti', () => {
    expect(run('build', file).status).toBe(0)
    const other = join(directory, 'altro.dndpack.json')
    writeFileSync(other, '{')
    expect(run('build', other).status).toBe(1)
    expect(readFileSync(other, 'utf8')).toBe('{')
    expect(run('validate', other)).toMatchObject({ status: 1, stderr: expect.stringContaining('JSON non valido') })
  })

  it('impedisce di esportare il pacchetto nel repository', () => {
    const result = run('build', join(root, 'dist/test.dndpack.json'))
    expect(result).toMatchObject({ status: 1, stderr: expect.stringContaining('fuori dal repository') })
  })
})
