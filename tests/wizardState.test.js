import { describe, it, expect } from 'vitest'
import { SPELLS } from '../src/lib/dataAccess.js'
import { createDraft, autofillDraft, finalScores, resetClassChoices, STEPS } from '../src/lib/characterBuilder.js'
import { assignScore, updateProgression, wizardState } from '../src/components/wizard/wizardState.js'

const complete = (classId = 'fighter') =>
  autofillDraft({ ...createDraft(), speciesId: 'dwarf', classId, backgroundId: 'soldier' }, SPELLS)

describe('Navigazione della creazione guidata', () => {
  it('elenca solo le scelte del passo corrente e di quelli già attraversati', () => {
    const start = wizardState(createDraft(), 'species', ['species'])
    expect(start.reachable).toEqual(['species'])
    expect(start.issues).toEqual([{ step: 'species', code: 'species' }])
    expect(start.canPreview).toBe(false)
  })

  it('permette di tornare al riepilogo solo se le scelte precedenti sono valide', () => {
    const draft = complete()
    expect(wizardState(draft, 'class', STEPS).reachable).toContain('review')
    draft.classSkills = []
    const state = wizardState(draft, 'class', STEPS)
    expect(state.reachable).toEqual(['species', 'class'])
    expect(state.issues).toContainEqual({ step: 'class', code: 'skills' })
    expect(state.canPreview).toBe(false)
  })

  it('aggiorna le tappe per nome anche quando cambia il numero di passi', () => {
    const caster = resetClassChoices(complete(), 'wizard')
    const state = wizardState(caster, 'class', STEPS)
    expect(state.steps).toEqual(STEPS)
    expect(state.reachable).not.toContain('review')
    const martial = resetClassChoices(complete('wizard'), 'fighter')
    const after = wizardState(martial, 'class', STEPS)
    expect(after.steps).not.toContain('spells')
    expect(after.steps.at(-1)).toBe('review')
    expect(after.index).toBe(1)
  })

  it('non duplica gli errori e non usa valori provvisori per l’anteprima', () => {
    const draft = complete()
    draft.standard = {}
    const state = wizardState(draft, 'abilities', STEPS)
    expect(state.issues).toEqual([{ step: 'abilities', code: 'standard' }])
    expect(state.canPreview).toBe(false)
    expect(state.reachable).not.toContain('review')
  })

  it('consente di risolvere un conflitto fra competenze anche tornando all’origine', () => {
    const draft = complete()
    draft.classSkills = ['athletics', 'perception']
    const state = wizardState(draft, 'background', STEPS)
    expect(state.issues).toEqual([{ step: 'background', code: 'skillConflict' }])
    expect(state.reachable).not.toContain('abilities')
    expect(wizardState(draft, 'class', STEPS).reachable).toContain('background')
  })

  it('mantiene le statistiche disponibili durante la selezione degli incantesimi', () => {
    const draft = complete('wizard')
    draft.spells.prepared = []
    const state = wizardState(draft, 'spells', STEPS)
    expect(state.canPreview).toBe(true)
    expect(state.issues).toEqual([{ step: 'spells', code: 'prepared' }])
    expect(state.reachable).not.toContain('review')
  })

  it('scarta gli incantesimi non più disponibili prima di ritagliare il numero delle scelte', () => {
    const draft = complete('wizard')
    const higher = SPELLS.find(spell => spell.level === 2 && spell.classes.includes('wizard'))
    const saved = [...draft.spells.prepared]
    draft.level = 3
    draft.spells.prepared.unshift(higher.id)
    const next = updateProgression(draft, { level: 1 }, SPELLS)
    expect(next.spells.prepared).toEqual(saved)
    expect(next.spells.cantrips).toEqual(draft.spells.cantrips)
    expect(draft.spells.prepared).toContain(higher.id)
  })

  it('calcola i punteggi parziali senza convertire aumenti ancora da scegliere', () => {
    const draft = complete()
    const base = finalScores(draft)
    draft.level = 4
    const diagnostics = []
    const scores = () => finalScores(draft, { onDiagnostic: event => diagnostics.push(event) })
    expect(scores()).toEqual(base)
    draft.asi[4] = { mode: 'plus2' }
    expect(scores()).toEqual(base)
    expect(diagnostics.filter(event => event.context.choiceId === 'asi')).toEqual([])
    expect(wizardState(draft, 'class', STEPS).errors.class).toContain('asi:4')
    draft.asi[4].a = 'str'
    expect(scores().str).toBe(base.str + 2)
    expect(wizardState(draft, 'class', STEPS).errors.class).not.toContain('asi:4')
  })
})

describe('assegnazione della serie standard', () => {
  it('scambia due valori senza alterare la bozza originale', () => {
    const scores = { str: 15, dex: 8, int: 10 }
    expect(assignScore(scores, 'str', 8)).toEqual({ str: 8, dex: 15, int: 10 })
    expect(scores.str).toBe(15)
  })

  it('sposta un valore già usato su una caratteristica libera', () => {
    expect(assignScore({ str: 15 }, 'dex', 15)).toEqual({ dex: 15 })
  })

  it('consente di sostituire, confermare o liberare un valore', () => {
    const scores = { str: 15 }
    expect(assignScore(scores, 'str', 10)).toEqual({ str: 10 })
    expect(assignScore(scores, 'str', 15)).toEqual(scores)
    expect(assignScore(scores, 'str', null)).toEqual({})
  })
})
