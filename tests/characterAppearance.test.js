import { describe, expect, it, vi } from 'vitest'
import { classTheme } from '../src/lib/classTheme.js'
import { defaultCharacter, normalizeCharacter } from '../src/lib/characterModel.js'
import { encodePortrait, isPortrait, portraitCrop } from '../src/lib/portrait.js'
import CLASSES from '../src/data/classes.json'

// A small, valid PNG for imported sheets.
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='

describe('Testata del personaggio', () => {
  it('assegna un tema distinto a ogni classe di base', () => {
    const themes = CLASSES.map(({ id }) => classTheme([{ classId: id }]))
    expect(themes.map(theme => theme.id)).toEqual(CLASSES.map(c => c.id))
    expect(new Set(themes.map(theme => theme.emblem)).size).toBe(CLASSES.length)
  })

  it('mantiene la prima classe anche con fonti esplicite e più livelli in un’altra classe', () => {
    const classes = [{ classId: 'druid@manuale', level: 1 }, { classId: 'fighter', level: 10 }]
    expect(classTheme(classes)).toEqual(classTheme([{ classId: 'druid' }]))
    expect(classTheme(classes.slice(1)).id).toBe('fighter')
  })

  it('usa la rocca per schede vecchie, vuote o con una classe sconosciuta', () => {
    for (const classes of [undefined, [], [{ classId: 'alchimista' }], [{ classId: 'constructor' }]]) {
      expect(classTheme(classes).id).toBe('adventurer')
    }
  })
})

describe('Ritratto', () => {
  it('rimane facoltativo e sopravvive al passaggio da JSON', () => {
    expect(defaultCharacter().portrait).toBe('')
    expect(normalizeCharacter({ name: 'Livia' }).portrait).toBe('')
    const saved = JSON.stringify({ ...defaultCharacter(), portrait: png })
    expect(normalizeCharacter(JSON.parse(saved)).portrait).toBe(png)
  })

  it('esclude risorse esterne, SVG e dati non validi o troppo grandi', () => {
    for (const value of ['https://example.org/a.png', 'blob:test', 'data:image/svg+xml;base64,PHN2Zz4=',
      'data:image/png;base64,abc', png + 'A'.repeat(100000), {}, null]) {
      expect(normalizeCharacter({ portrait: value }).portrait).toBe('')
    }
  })

  it('ritaglia al centro e limita gli spostamenti ai bordi della foto', () => {
    expect(portraitCrop(800, 600, 1, 400, 300)).toEqual({ left: 100, top: 0, size: 600 })
    expect(portraitCrop(600, 800, 1, 300, 400)).toEqual({ left: 0, top: 100, size: 600 })
    expect(portraitCrop(600, 800, 2, -15, 940)).toEqual({ left: 0, top: 500, size: 300 })
    expect(portraitCrop(600, 800, 2, 700, 0)).toEqual({ left: 300, top: 0, size: 300 })
  })

  it('riduce la qualità quando il primo ritaglio supera lo spazio previsto', () => {
    const jpeg = 'data:image/jpeg;base64,/9j/AAAA'
    const toDataURL = vi.fn().mockReturnValueOnce(jpeg + 'A'.repeat(100000)).mockReturnValue(jpeg)
    expect(isPortrait(encodePortrait({ toDataURL }))).toBe(true)
    expect(toDataURL.mock.calls[0][0]).toBe('image/jpeg')
    expect(toDataURL).toHaveBeenCalledTimes(2)
    expect(toDataURL.mock.calls[1][1]).toBeLessThan(toDataURL.mock.calls[0][1])
  })
})
