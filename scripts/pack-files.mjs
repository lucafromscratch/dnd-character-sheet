import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = fileURLToPath(new URL('../', import.meta.url))
export const manifest = {
  id: 'srd-5-2-1-it',
  name: 'SRD 5.2.1 italiano',
  version: '5.2.1',
  schemaVersion: 2,
  language: 'it',
  ruleset: '2024',
  attribution: readFileSync(resolve(root, 'public/ATTRIBUTION.txt'), 'utf8').trim(),
}
const manual = 'dnd-private-data/packages/phb-2024-it-v2.dndpack.json'
const local = resolve(root, '..', manual)
const archived = resolve(root, '../dnd-character-sheet-archive', manual)
export const privatePath = !existsSync(local) && existsSync(archived) ? archived : local
export const defaultPath = resolve(root, '../dnd-private-data/packages', manifest.id + '-v2.dndpack.json')

export function readJson(path) {
  const contents = readFileSync(path, 'utf8')
  try {
    return JSON.parse(contents)
  } catch {
    throw new Error('JSON non valido: ' + path)
  }
}
