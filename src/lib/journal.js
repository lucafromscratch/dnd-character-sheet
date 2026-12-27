import { v4 as uuid } from 'uuid'

export const sections = ['entries', 'npcs', 'places']
export const keyFor = (kind, id) => kind + ':' + id
const lower = text => String(text ?? '').trim().toLowerCase()
export const fold = text => lower(text).normalize('NFD').replace(/\p{M}/gu, '')
const array = value => Array.isArray(value) ? value : []
const wiki = /\[\[([^\[\]\n]+)\]\]/gu
const numberOf = e => e.type === 'session' ? String(e.number ?? '') : ''

export function normalizeCampaign(saved = {}, importedTitle = '') {
  const { legacyText, ...data } = saved
  const entries = array(data.entries).map(item => {
    const title = String(item.title || item.context || item.session || '')
    const number = title.match(/^(?:sessione|session)\s*#?\s*(\d+)\b/i)?.[1]
    return {
      ...item, id: item.id || uuid(), title, body: String(item.body || ''), type: item.type || 'session',
      number: item.number ?? number ?? '', date: String(item.date || ''), tags: array(item.tags),
      links: array(item.links), clues: array(item.clues), references: array(item.references),
    }
  })
  if (!entries.length && typeof legacyText === 'string' && legacyText.trim()) {
    entries.push({ id: uuid(), type: 'day', title: importedTitle, body: legacyText, number: '', date: '',
      tags: [], links: [], clues: [], references: [] })
  }
  const profiles = items => array(items).map(item => ({ ...item, id: item.id || uuid(), name: item.name || '' }))
  const campaign = { ...data, id: data.id || uuid(), name: data.name || '', entries,
    npcs: profiles(data.npcs), places: profiles(data.places) }
  return resolveReferences(campaign)
}

export function validCampaignData(data) {
  if (!data || !sections.some(key => Array.isArray(data[key])) ||
      (data.name != null && typeof data.name !== 'string')) return false
  const clues = new Set()
  for (const section of sections) {
    if (data[section] !== undefined && !Array.isArray(data[section])) return false
    const ids = new Set()
    for (const item of data[section] ?? []) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return false
      if (item.id != null) {
        if (!['string', 'number'].includes(typeof item.id) || ids.has(String(item.id))) return false
        ids.add(String(item.id))
      }
      for (const key of ['name', 'location', 'role', 'description', 'notes', 'body', 'title', 'date']) {
        if (item[key] != null && typeof item[key] !== 'string') return false
      }
      for (const key of ['tags', 'links', 'clues', 'references']) {
        if (item[key] != null && !Array.isArray(item[key])) return false
      }
      if (item.tags?.some(tag => typeof tag !== 'string' && typeof tag?.name !== 'string') ||
          item.references?.some(ref => !ref?.id || typeof ref.label !== 'string')) return false
      for (const clue of item.clues ?? []) {
        if (!clue?.id || clues.has(clue.id) || typeof clue.text !== 'string') return false
        clues.add(clue.id)
      }
    }
  }
  return true
}

// Keep IDs inside the campaign so links, clues and references survive. Only
// the campaign itself receives a fresh ID, even when reimporting its own file.
export function importCampaign(input, campaigns, fallback, importedTitle) {
  const data = input?.notes
  if (input?.format !== 'dnd-campaign-notes' || ![1, 2].includes(input.version) || !validCampaignData(data)) return null
  const base = data.name?.trim() || fallback
  const names = new Set(campaigns.map(c => fold(c.name || fallback)))
  let name = base
  for (let n = 2; names.has(fold(name)); n++) name = base + ' (' + n + ')'
  return normalizeCampaign({ ...data, id: uuid(), name }, importedTitle)
}

export function newItem(kind, campaign, name = '', today = new Date()) {
  const id = uuid()
  if (kind === 'places') return { id, name, description: '', notes: '' }
  if (kind === 'npcs') return { id, name, role: '', location: '', notes: '', tags: [] }
  const number = campaign.entries.reduce((n, e) => Math.max(n, Number(numberOf(e)) || 0), 0) + 1
  const date = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
  return { id, type: 'session', number, date, title: '', body: '', tags: [], clues: [], links: [], references: [] }
}

// The editor replaces arrays and items immutably. Body edits can reuse the
// title lookup until a note is added, removed, renamed or renumbered.
const lookups = new WeakMap()
function referenceLookup(entries) {
  const titles = new Map()
  const ids = new Set()
  for (const entry of entries) {
    ids.add(entry.id)
    const labels = [entry.title]
    if (numberOf(entry)) labels.push('Sessione ' + entry.number, 'Session ' + entry.number)
    for (const label of labels.map(lower).filter(Boolean)) {
      if (titles.has(label) && titles.get(label) !== entry.id) titles.set(label, null)
      else titles.set(label, entry.id)
    }
  }
  return { titles, ids }
}

// A typed [[label]] keeps its target ID through title changes. Plain text stays untouched.
function resolveEntry(entry, { titles, ids }) {
  if (!entry.references.length && !entry.body.includes('[[')) return entry
  const saved = new Map(entry.references.map(ref => [lower(ref.label), ref.id]))
  const matches = new Map()
  for (const [, label] of entry.body.matchAll(wiki)) {
    const key = lower(label)
    const id = saved.get(key) || titles.get(key)
    if (id !== entry.id && ids.has(id)) matches.set(key, { label, id })
  }
  const references = [...matches.values()]
  if (references.length === entry.references.length &&
      references.every((r, i) => r.id === entry.references[i].id && r.label === entry.references[i].label)) return entry
  return { ...entry, references }
}

export function resolveReferences(campaign) {
  const lookup = referenceLookup(campaign.entries)
  const entries = campaign.entries.map(entry => resolveEntry(entry, lookup))
  lookups.set(entries, lookup)
  return { ...campaign, entries }
}

export function updateItem(campaign, kind, id, fields) {
  const items = campaign[kind].slice()
  const index = items.findIndex(item => item.id === id)
  if (index < 0) return campaign
  items[index] = { ...items[index], ...fields }
  const next = { ...campaign, [kind]: items }
  if (kind !== 'entries') return next
  const previous = campaign.entries[index]
  if (previous.title !== items[index].title || numberOf(previous) !== numberOf(items[index]) ||
      previous.id !== items[index].id) return resolveReferences(next)
  const lookup = lookups.get(campaign.entries) ?? referenceLookup(items)
  lookups.set(items, lookup)
  if ('body' in fields || 'references' in fields) items[index] = resolveEntry(items[index], lookup)
  return next
}

export function linkEntries(campaign, source, target) {
  const from = campaign.entries.find(e => e.id === source)
  const to = campaign.entries.find(e => e.id === target)
  if (!from || !to || source === target || from.links.includes(target) || to.links.includes(source)) return campaign
  return updateItem(campaign, 'entries', source, { links: [...from.links, target] })
}

function removeTarget(entry, target) {
  const labels = new Set(entry.references.filter(ref => ref.id === target).map(ref => lower(ref.label)))
  if (!labels.size && !entry.links.includes(target)) return entry
  return {
    ...entry,
    body: entry.body.replace(wiki, (match, label) => labels.has(lower(label)) ? label : match),
    references: entry.references.filter(ref => ref.id !== target),
    links: entry.links.filter(id => id !== target),
  }
}

export function unlinkEntries(campaign, a, b) {
  return { ...campaign, entries: campaign.entries.map(entry => {
    if (entry.id === a) return removeTarget(entry, b)
    if (entry.id === b) return removeTarget(entry, a)
    return entry
  }) }
}

export function deleteItem(campaign, kind, id) {
  const keep = campaign[kind].filter(item => item.id !== id)
  if (kind === 'entries') return resolveReferences({ ...campaign, entries: keep.map(entry => removeTarget(entry, id)) })
  return { ...campaign, [kind]: keep }
}

export function excerpt(text, offset = 0, length = 110) {
  let start = Math.max(0, Math.min(offset - 36, text.length - length))
  if (start > 0) {
    const boundary = text.lastIndexOf(' ', start)
    if (start < 18) start = 0
    else if (boundary >= start - 18) start = boundary + 1
  }
  return (start ? '…' : '') + text.slice(start, start + length).replace(/\s+/g, ' ').trim()
    + (text.length > start + length ? '…' : '')
}

export function entryMeta(entry, t, locale) {
  const type = [t('notes.type_' + entry.type), numberOf(entry)].filter(Boolean).join(' ')
  const date = /^\d{4}-\d\d-\d\d$/.test(entry.date) ? new Date(entry.date + 'T12:00:00') : null
  return [type, date && !isNaN(date) ? date.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }) : entry.date]
    .filter(Boolean).join(' · ')
}

function byTime(a, b) {
  return b.date.localeCompare(a.date) || (Number(numberOf(b)) || 0) - (Number(numberOf(a)) || 0)
}

function nameMatcher(profiles) {
  const names = new Map()
  for (const node of profiles) {
    const key = lower(node.item.name)
    if (!key) continue
    if (!names.has(key)) names.set(key, [])
    names.get(key).push(node.key)
  }
  const alternatives = [...names.keys()].sort((a, b) => b.length - a.length)
    .map(name => name.replace(/[.*+?^$\{\}()|[\]\\]/g, '\\$&')).join('|')
  // Only whole names count. A longer place name wins over a shorter one inside it.
  const pattern = alternatives
    ? new RegExp('(?<![\\p{L}\\p{M}\\p{N}_])(?:' + alternatives + ')(?![\\p{L}\\p{M}\\p{N}_])', 'giu') : null
  return text => pattern ? [...text.matchAll(pattern)].map(match => ({
    offset: match.index, text: match[0], targets: names.get(lower(match[0])) || [],
  })) : []
}

// Cache keys, never nodes. The same mention may point to a newly edited
// profile or note in the next snapshot, and back links must use its new node.
function analyzeEntry(entry, matchNames, nodes, t, locale) {
  const refs = new Map(entry.references.map(ref => [lower(ref.label), keyFor('entries', ref.id)]))
  const hits = []
  const links = new Map()
  function mention(hit, text) {
    for (const key of hit.targets) {
      if (!links.has(key)) links.set(key, excerpt(text, hit.offset))
    }
  }
  let start = 0
  function scan(end) {
    for (const hit of matchNames(entry.body.slice(start, end))) {
      hit.offset += start
      hits.push(hit)
      mention(hit, entry.body)
    }
  }
  for (const match of entry.body.matchAll(wiki)) {
    const target = refs.get(lower(match[1]))
    if (!nodes.has(target)) continue
    scan(match.index)
    hits.push({ text: match[0], offset: match.index, targets: [target] })
    if (!links.has(target)) links.set(target, excerpt(entry.body, match.index))
    start = match.index + match[0].length
  }
  scan(entry.body.length)
  for (const hit of matchNames(entry.title)) mention(hit, entry.title)
  return { hits, links, meta: entryMeta(entry, t, locale) }
}

// Each editor keeps its own cache. Rebuild the graph from cached contributions
// so reciprocal links and their order remain correct even after a deletion.
export function createJournalIndex() {
  const cache = {}
  return (campaign, t, locale) => journalIndex(campaign, t, locale, cache)
}

export function journalIndex(campaign, t, locale, cache = {}) {
  const nodes = new Map()
  const add = (kind, item, label, meta, content) => {
    const key = keyFor(kind, item.id)
    const node = { kind, item, key, label, meta, content, neighbors: new Map() }
    nodes.set(key, node)
    return node
  }
  const entries = [...campaign.entries].sort(byTime).map(e => add('entries', e,
    e.title.trim() || t('notes.untitled'), '', e.body))
  const npcs = campaign.npcs.map(n => add('npcs', n, n.name.trim() || t('notes.unnamedNpc'),
    [n.role, n.location].filter(Boolean).join(' · '), n.notes || ''))
  const places = campaign.places.map(p => add('places', p, p.name.trim() || t('notes.unnamedPlace'), p.description || '', p.notes || ''))
  const byPlace = new Map(places.map(node => [lower(node.item.name), node]))
  // Older diaries may refer to a place by tag or NPC location only.
  const addPlace = name => {
    const key = lower(name)
    if (!key || byPlace.has(key)) return
    const node = add('places', { id: 'location:' + key, name: name.trim() }, name.trim(), '', '')
    node.implicit = true
    byPlace.set(key, node)
    places.push(node)
  }
  for (const npc of npcs) addPlace(npc.item.location)
  for (const entry of campaign.entries) {
    for (const tag of entry.tags) if (['visited', 'todo'].includes(tag.type)) addPlace(tag.name)
  }
  const profiles = [...npcs, ...places]
  // Include implicit places and homonyms, without invalidating on profile notes.
  const signature = JSON.stringify(profiles.map(n => [n.key, n.item.name]))
  if (cache.signature !== signature || cache.locale !== locale || cache.t !== t || cache.id !== campaign.id) {
    Object.assign(cache, { signature, locale, t, id: campaign.id, matchNames: nameMatcher(profiles), entries: new WeakMap() })
  }
  function connect(a, b, quote = '') {
    if (!a || !b || a === b || a.neighbors.has(b.key)) return
    a.neighbors.set(b.key, quote)
    b.neighbors.set(a.key, quote)
  }
  const clues = []
  for (const node of entries) {
    const entry = node.item
    let analysis = cache.entries.get(entry)
    if (!analysis) {
      analysis = analyzeEntry(entry, cache.matchNames, nodes, t, locale)
      cache.entries.set(entry, analysis)
    }
    node.meta = analysis.meta
    node.hits = analysis.hits.map(hit => ({ ...hit, targets: hit.targets.map(key => nodes.get(key)) }))
    for (const [key, quote] of analysis.links) connect(node, nodes.get(key), quote)
    for (const tag of entry.tags) {
      if (['visited', 'todo'].includes(tag.type)) connect(node, byPlace.get(lower(tag.name)), tag.name)
      if (tag.type === 'person') connect(node, npcs.find(n => lower(n.item.name) === lower(tag.name)), tag.name)
    }
    for (const id of entry.links) connect(node, nodes.get(keyFor('entries', id)))
    for (const clue of entry.clues) clues.push({ ...clue, source: node })
  }
  for (const npc of npcs) {
    if (lower(npc.item.location)) connect(npc, byPlace.get(lower(npc.item.location)))
  }
  const sessions = entries.filter(n => n.item.type === 'session')
  return { nodes, entries, npcs, places, clues, sessions }
}

export function searchJournal(index, query) {
  const term = fold(query)
  const matches = text => fold(text).includes(term)
  const results = {}
  for (const kind of sections) {
    results[kind] = index[kind].filter(n => !term || matches([n.label, n.meta, n.content, n.item.date,
      ...(n.item.tags || []).map(tag => tag.name ?? tag)].join(' ')))
  }
  results.clues = index.clues.filter(c => !term || matches(c.text + ' ' + c.source.label))
  return results
}

export function suggestionAt(text, position) {
  const prefix = text.slice(0, position)
  const token = prefix.match(/(?:^|[^\p{L}\p{N}_])(@[^@\n[\]]{0,80})$/u)?.[1]
    || prefix.match(/\[\[[^\n[\]]{0,100}$/u)?.[0]
  if (!token) return null
  const notesOnly = token.startsWith('[[')
  return { start: position - token.length, end: position, notesOnly, query: token.slice(notesOnly ? 2 : 1).trim() }
}
