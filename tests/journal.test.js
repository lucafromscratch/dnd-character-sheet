import { describe, expect, it, vi } from 'vitest'
import {
  createJournalIndex, deleteItem, journalIndex, linkEntries, newItem, normalizeCampaign, searchJournal,
  suggestionAt, unlinkEntries, updateItem,
} from '../src/lib/journal.js'

const index = campaign => journalIndex(campaign, key => key, 'it')
const start = () => normalizeCampaign({
  entries: [
    { id: 'a', title: 'Sessione 1', body: 'Eldrin a Valdombra. ELDRIN non è Eldrino.' },
    { id: 'b', title: 'Sessione 5', body: 'Torna Eldrin a Valdombra Alta.' },
    { id: 'c', title: 'Sessione 12', body: 'Eldrino non è qui.' },
  ],
  npcs: [{ id: 'x', name: 'Eldrin' }],
  places: [{ id: 'y', name: 'Valdombra' }, { id: 'z', name: 'Valdombra Alta' }],
})
const neighbors = (data, key) => [...index(data).nodes.get(key).neighbors.keys()]

describe('Campaign journal', () => {
  it('preserves old fields, dates, character notes, and never resurrects deleted legacy text', () => {
    const campaign = normalizeCampaign({ legacyText: 'Prima avventura' }, 'Ricordi')
    expect(campaign.entries[0]).toMatchObject({ title: 'Ricordi', body: 'Prima avventura' })
    expect(normalizeCampaign({ ...campaign, entries: [] }).entries).toEqual([])
    const old = { context: 'Il porto', date: '2021-08-28', tags: [{ type: 'todo', name: 'Faro' }] }
    const restored = normalizeCampaign({ entries: [old] })
    expect(restored.entries[0]).toMatchObject({ ...old, title: 'Il porto' })
    expect(index(restored).places[0].neighbors.size).toBe(1)
    expect(normalizeCampaign(restored)).toEqual(restored)
  })
  it('indexes whole names once per note, preferring the longest match and respecting punctuation', () => {
    const data = start()
    expect(neighbors(data, 'npcs:x')).toEqual(['entries:b', 'entries:a'])
    expect(neighbors(data, 'places:y')).toEqual(['entries:a'])
    expect(neighbors(data, 'places:z')).toEqual(['entries:b'])
    expect(index(data).nodes.get('entries:a').hits.map(h => h.text)).toEqual(['Eldrin', 'Valdombra', 'ELDRIN'])
    const changed = updateItem(data, 'entries', 'c', { body: 'L’Èlia (I) è tornata.' })
    const added = { ...changed, npcs: [...changed.npcs, { name: 'Èlia (I)', id: 'new' }] }
    expect(neighbors(added, 'npcs:new')).toEqual(['entries:c'])
    expect(neighbors(deleteItem(added, 'npcs', 'new'), 'entries:c')).toEqual([])
  })
  it('keeps homonyms accessible and links NPC locations without adding fictitious appearances', () => {
    const data = updateItem(start(), 'npcs', 'x', { name: 'Valdombra', location: 'Capitale' })
    expect(index(data).nodes.get('entries:a').hits[0].targets).toHaveLength(2)
    expect(neighbors(data, 'npcs:x')).toEqual(['entries:a', 'places:location:capitale'])
  })
  it('supports stable bidirectional links, duplicate prevention, unlink and deletion', () => {
    const linked = linkEntries(start(), 'a', 'c')
    expect(linkEntries(linked, 'c', 'a')).toBe(linked)
    expect(linkEntries(linked, 'a', 'a')).toBe(linked)
    const changed = updateItem(linked, 'entries', 'a', { title: 'Cambiato' })
    expect(neighbors(changed, 'entries:c')).toEqual(['entries:a'])
    expect(neighbors(unlinkEntries(changed, 'c', 'a'), 'entries:c')).toEqual([])
    expect(deleteItem(linked, 'entries', 'c').entries[0].links).toEqual([])
  })
  it('resolves typed links and preserves labels on renaming or removing the target', () => {
    const data = updateItem(start(), 'entries', 'c', { body: 'Vedi [[Sessione 1]] e [[Sessione 1]].' })
    const changed = updateItem(data, 'entries', 'a', { title: 'A', number: 23 })
    expect(neighbors(changed, 'entries:c')).toEqual(['entries:a'])
    expect(neighbors(changed, 'entries:a')).toContain('entries:c')
    expect(unlinkEntries(changed, 'a', 'c').entries[2].body).toBe('Vedi Sessione 1 e Sessione 1.')
    expect(deleteItem(changed, 'entries', 'a').entries[1].body).toBe('Vedi Sessione 1 e Sessione 1.')
    expect(neighbors(updateItem(changed, 'entries', 'c', { body: '' }), 'entries:c')).toEqual([])
  })
  it('sorts sessions, creates the next number, searches diacritics and keeps clues in their campaign', () => {
    const data = updateItem(start(), 'entries', 'b', { clues: [{ text: 'Perché?', done: false }] })
    expect(newItem('entries', data).number).toBe(13)
    expect(index(data).sessions.map(n => n.item.number)).toEqual(['12', '5', '1'])
    expect(searchJournal(index(data), 'perche').clues[0].source.key).toBe('entries:b')
    expect(searchJournal(index(data), 'VALDOMBRA').entries).toHaveLength(2)
    expect(index(normalizeCampaign()).clues).toHaveLength(0)
    expect(index(data).clues).toHaveLength(1)
  })
  it('opens suggestions at the caret and ignores e-mails and finished links', () => {
    expect(suggestionAt('Vai @El domani', 7)).toEqual({ start: 4, end: 7, notesOnly: false, query: 'El' })
    expect(suggestionAt('[[La torre', 10)?.notesOnly).toBe(true)
    expect(suggestionAt('[[La torre]]', 12)).toBeNull()
    expect(suggestionAt('a@b.it', 6)).toBeNull()
  })
})

describe('Indice incrementale del Diario', () => {
  it('riesamina solo il testo modificato e conserva i riferimenti risolti degli altri appunti', () => {
    const build = createJournalIndex()
    const translate = vi.fn(key => key)
    const campaign = updateItem(start(), 'entries', 'b', { body: 'Eldrin [[Sessione 1]]' })
    const before = build(campaign, translate, 'it')
    translate.mockClear()
    const changed = updateItem(campaign, 'entries', 'a', { body: 'Visita a Valdombra' })
    const after = build(changed, translate, 'it')
    expect(changed.entries[1]).toBe(campaign.entries[1])
    expect(translate.mock.calls).toEqual([['notes.type_session']])
    expect(after.nodes.get('npcs:x').neighbors.size).toBe(1)
    expect(before.nodes.get('npcs:x').neighbors.size).toBe(2)
    const target = after.nodes.get('entries:b').hits[1].targets[0]
    expect(target).toBe(after.nodes.get('entries:a'))
    expect(target.content).toBe('Visita a Valdombra')
  })

  it('resta equivalente al ricalcolo completo per testi, omonimi, luoghi impliciti, date, indizi e lingua', () => {
    const build = createJournalIndex()
    const translate = key => key
    function check(campaign, lang = 'it') {
      const current = build(campaign, translate, lang)
      const fresh = journalIndex(campaign, translate, lang)
      const snapshot = graph => ({
        nodes: [...graph.nodes.values()].map(({ key, label, content, meta, hits, neighbors }) => ({
          key, label, content, meta, neighbors: [...neighbors],
          hits: hits?.map(hit => ({ ...hit, targets: hit.targets.map(target => target.key) })),
        })),
        clues: graph.clues.map(clue => ({ ...clue, source: clue.source.key })),
        sessions: graph.sessions.map(n => n.key),
      })
      expect(snapshot(current)).toEqual(snapshot(fresh))
      return campaign
    }
    let data = check(start())
    data = check(updateItem(data, 'entries', 'a', { body: '[[Sessione 5]] e Eldrin a Porto', date: '2026-07-14' }))
    data = check(updateItem(data, 'entries', 'b', { title: 'Porto', tags: [{ type: 'visited', name: 'Porto' }] }))
    data = check(updateItem(data, 'entries', 'b', { body: '[[Sessione 1]]', clues: [{ id: 'x', text: 'Indizio' }] }))
    data = check(linkEntries(data, 'c', 'a'))
    data = check(updateItem(data, 'npcs', 'x', { name: 'Porto', location: 'Costa' }))
    data = check(updateItem(data, 'entries', 'b', { tags: [], number: 9 }))
    data = check(unlinkEntries(data, 'a', 'c'))
    data = check(deleteItem(data, 'entries', 'b'))
    check(data, 'en')
    check(normalizeCampaign({ entries: [{ id: 'a', body: 'Altra campagna' }] }))
  })

  it('risolve i titoli ambigui quando uno sparisce e conserva il bersaglio durante le rinomine', () => {
    const data = normalizeCampaign({ entries: [
      { id: 'a', body: '[[Porto]]' }, { id: 'b', title: 'Porto' }, { id: 'c', title: 'Porto' },
    ] })
    expect(data.entries[0].references).toEqual([])
    const next = deleteItem(data, 'entries', 'b')
    expect(next.entries[0].references).toEqual([{ id: 'c', label: 'Porto' }])
    const renamed = updateItem(next, 'entries', 'c', { title: 'Altro' })
    expect(renamed.entries[0]).toBe(next.entries[0])
    expect(updateItem(renamed, 'entries', 'a', { body: '[[Porto]]!' }).entries[0].references).toEqual(next.entries[0].references)
  })
})
