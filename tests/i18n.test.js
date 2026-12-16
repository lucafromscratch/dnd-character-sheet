import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import it_ from '../src/i18n/it.json'
import en from '../src/i18n/en.json'

const flat = (obj, prefix = '') => Object.entries(obj).flatMap(([k, v]) => (typeof v === 'object' ? flat(v, `${prefix}${k}.`) : [`${prefix}${k}`]))
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name)
  return e.isDirectory() ? walk(p) : /\.(svelte|js)$/.test(e.name) ? [p] : []
})
const source = walk('src').filter((f) => !f.includes('i18n')).map((f) => fs.readFileSync(f, 'utf8')).join('\n')

describe('traduzioni', () => {
  it('italiano e inglese hanno le stesse chiavi', () => {
    expect(flat(en).sort()).toEqual(flat(it_).sort())
  })
  it('ogni chiave usata nel codice esiste', () => {
    const have = new Set(flat(it_))
    const used = [...source.matchAll(/\$t\('([A-Za-z0-9_.]+)'\)/g)].map((m) => m[1])
    expect(used.filter((k) => !have.has(k))).toEqual([])
  })
})
