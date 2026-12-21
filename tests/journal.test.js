import { describe, expect, it } from 'vitest'
import {
  deleteItem, journalIndex, linkEntries, newItem, normalizeCampaign, searchJournal,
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
