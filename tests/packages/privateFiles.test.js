import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { build } from 'vite'

describe('Separazione dei file privati dalla build', () => {
  let root
  const bundle = () => build({ root, configFile: resolve('vite.config.js'), logLevel: 'silent' })
  function add(file, content) {
    const path = join(root, file)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, content)
  }

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'srd-build-'))
    add('index.html', '<p>SRD</p>')
    cpSync('public', join(root, 'public'), { recursive: true })
    add('public/ATTRIBUTION.txt', 'CC BY 4.0')
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it.each([
    'backup/example.dndpack.json',
    'tests-private/example.test.js',
    'dnd-private-data/backup.json',
    'App-dnd-privati.zip',
    'backup/old.bundle',
    'backup/source.pdf',
  ])('interrompe la build prima di copiare public/%s', async file => {
    add('public/' + file, '{}')
    await expect(bundle()).rejects.toThrow('File privato')
    expect(existsSync(join(root, 'dist', file))).toBe(false)
  })

  it('blocca anche un pacchetto importato direttamente da un modulo', async () => {
    add('src/example.dndpack.json', '{"name":"test"}')
    add('src/index.js', "import data from './example.dndpack.json'; console.log(data.name)")
    add('index.html', '<script type="module" src="/src/index.js"></script>')
    await expect(bundle()).rejects.toThrow('File privato')
  })

  it('versiona la cache con i contenuti della build e ignora file pubblici estranei', async () => {
    const source = () => readFileSync(join(root, 'dist/sw.js'), 'utf8')
    add('public/extra.json', '{}')
    await bundle()
    const first = source()
    expect(first).toContain('ATTRIBUTION.txt')
    expect(first).toContain('index.html')
    expect(first).not.toContain('extra.json')
    expect(first).not.toContain('__OFFLINE_')
    await bundle()
    expect(source()).toBe(first)
    add('public/grimoire.svg', '<svg/>')
    await bundle()
    const updated = source()
    expect(updated).not.toBe(first)
    add('index.html', '<p>SRD aggiornato</p>')
    await bundle()
    expect(source()).not.toBe(updated)
  })

  it('permette i test locali e distribuisce l’attribuzione', async () => {
    add('tests-private/example.test.js', 'test')
    await bundle()
    expect(readFileSync(join(root, 'dist/LICENSE.txt'), 'utf8')).toBe(readFileSync('LICENSE', 'utf8'))
    expect(existsSync(join(root, 'dist/tests-private'))).toBe(false)
    expect(readFileSync(join(root, 'dist/ATTRIBUTION.txt'), 'utf8')).toBe('CC BY 4.0')
  })
})
