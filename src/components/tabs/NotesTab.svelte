<script>
  import Choice from '../ui/Choice.svelte'
  import { askConfirm } from '../../stores/dialog.js'
  import { v4 as uuidv4 } from 'uuid'
  import { notesData, updateNotesData } from '../../stores/notes.js'
  import { t } from '../../i18n/index.js'

  let section = 'journal'
  let selectedEntryId = ''
  let selectedNpcId = ''
  let selectedPlaceId = ''
  let search = ''
  let highlightLayer

  const normalizedData = (saved) => {
    const hasLegacyText = typeof saved.legacyText === 'string' && saved.legacyText.trim()
    if (saved && Array.isArray(saved.entries) && Array.isArray(saved.npcs)
      && (saved.entries.length > 0 || saved.npcs.length > 0 || saved.places?.length > 0 || !hasLegacyText)) {
      return {
        ...saved,
        places: Array.isArray(saved.places) ? saved.places : [],
        entries: saved.entries.map(({ date, session, context, ...entry }) => ({
          ...entry,
          type: entry.type || 'session',
          title: entry.title || context || session || '',
          body: entry.body || '',
          tags: entry.tags || [],
        })),
      }
    }
    const legacy = hasLegacyText
      ? [{ id: 'legacy-notes', type: 'day', title: $t('notes.importedTitle'), body: saved.legacyText, tags: [] }]
      : []
    return { entries: legacy, npcs: [], places: [] }
  }
  $: data = normalizedData($notesData)
  $: if (section === 'journal' && !data.entries.some(entry => entry.id === selectedEntryId)) selectedEntryId = data.entries[0]?.id ?? ''
  $: if (section === 'npcs' && !data.npcs.some(npc => npc.id === selectedNpcId)) selectedNpcId = data.npcs[0]?.id ?? ''
  $: if (section === 'places' && !data.places.some(place => place.id === selectedPlaceId)) selectedPlaceId = data.places[0]?.id ?? ''
  $: selectedEntry = data.entries.find(entry => entry.id === selectedEntryId)
  $: selectedNpc = data.npcs.find(npc => npc.id === selectedNpcId)
  $: selectedPlace = data.places.find(place => place.id === selectedPlaceId)
  $: visibleEntries = data.entries.filter(item => matchesFilter(item, search))
  $: visibleNpcs = data.npcs.filter(item => matchesFilter(item, search))
  $: visiblePlaces = data.places.filter(item => matchesFilter(item, search))
  $: mentionParts = splitNpcMentions(selectedEntry?.body || '', data.npcs, data.entries, data.places)

  const persist = (next) => updateNotesData(next)
  const addEntry = () => {
    const entry = { id: uuidv4(), type: 'session', title: '', body: '', tags: [] }
    search = ''
    persist({ ...data, entries: [entry, ...data.entries] })
    selectedEntryId = entry.id
    section = 'journal'
  }
  const updateEntry = (id, changes) => {
    const current = normalizedData($notesData)
    persist({ ...current, entries: current.entries.map(entry => entry.id === id ? { ...entry, ...changes } : entry) })
  }
  const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const splitNpcMentions = (text, npcs, entries = data.entries, savedPlaces = data.places) => {
    const unique = [...new Map(npcs.filter(npc => npc.name?.trim()).map(npc => [npc.name.trim().toLocaleLowerCase(), npc])).values()]
      .sort((a, b) => b.name.trim().length - a.name.trim().length)
    const npcNames = new Set(unique.map(npc => npc.name.trim().toLocaleLowerCase()))
    const places = [...new Map([
      ...savedPlaces.map(place => place.name?.trim()).filter(Boolean),
      ...npcs.map(npc => npc.location?.trim()).filter(Boolean),
      ...entries.flatMap(entry => entry.tags || [])
        .filter(tag => ['visited', 'todo'].includes(tag.type) && tag.name?.trim())
        .map(tag => tag.name.trim()),
    ].filter(name => !npcNames.has(name.toLocaleLowerCase())).map(name => [name.toLocaleLowerCase(), name])).values()]
      .sort((a, b) => b.length - a.length)
    const targets = [...unique.map(npc => ({ name: npc.name.trim(), npcId: npc.id, placeName: null, placeId: null })), ...places.map(name => ({ name, npcId: null, placeName: name, placeId: savedPlaces.find(place => place.name?.trim().toLocaleLowerCase() === name.toLocaleLowerCase())?.id || null }))]
      .sort((a, b) => b.name.length - a.name.length)
    if (!targets.length || !text) return [{ text, npcId: null, placeName: null }]
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}_])(${targets.map(target => escapeRegex(target.name)).join('|')})(?![\\p{L}\\p{N}_])`, 'giu')
    const parts = []
    let last = 0
    for (const match of text.matchAll(pattern)) {
      if (match.index > last) parts.push({ text: text.slice(last, match.index), npcId: null, placeName: null, placeId: null })
      const target = targets.find(item => item.name.toLocaleLowerCase() === match[0].toLocaleLowerCase())
      parts.push({ text: match[0], npcId: target?.npcId || null, placeName: target?.placeName || null, placeId: target?.placeId || null })
      last = match.index + match[0].length
    }
    if (last < text.length) parts.push({ text: text.slice(last), npcId: null, placeName: null, placeId: null })
    return parts.length ? parts : [{ text, npcId: null, placeName: null, placeId: null }]
  }
  const openMention = (part) => {
    search = ''
    if (part.npcId) {
      section = 'npcs'
      selectedNpcId = part.npcId
      return
    }
    if (part.placeName) {
      if (part.placeId) {
        section = 'places'
        selectedPlaceId = part.placeId
        return
      }
      section = 'journal'
      const linked = data.entries.find(entry => (entry.tags || []).some(tag => ['visited', 'todo'].includes(tag.type) && tag.name.toLocaleLowerCase() === part.placeName.toLocaleLowerCase()))
      search = part.placeName
      selectedEntryId = linked?.id || data.entries.find(entry => `${entry.title || ''} ${entry.body || ''}`.toLocaleLowerCase().includes(part.placeName.toLocaleLowerCase()))?.id || ''
    }
  }
  const onBodyInput = (event, id) => {
    const body = event.currentTarget.value
    updateEntry(id, { body })
  }
  const syncHighlightScroll = (event) => {
    if (highlightLayer) {
      highlightLayer.scrollTop = event.currentTarget.scrollTop
      highlightLayer.scrollLeft = event.currentTarget.scrollLeft
    }
  }
  const deleteEntry = async (id) => {
    if (!(await askConfirm($t('notes.deleteEntryConfirm')))) return
    persist({ ...data, entries: data.entries.filter(entry => entry.id !== id) })
    selectedEntryId = ''
  }
  const addNpc = () => {
    const npc = { id: uuidv4(), name: '', role: '', location: '', notes: '', tags: [] }
    search = ''
    persist({ ...data, npcs: [npc, ...data.npcs] })
    selectedNpcId = npc.id
    section = 'npcs'
  }
  const updateNpc = (id, changes) => persist({
    ...normalizedData($notesData),
    npcs: normalizedData($notesData).npcs.map(npc => npc.id === id ? { ...npc, ...changes } : npc),
  })
  const deleteNpc = async (id) => {
    if (!(await askConfirm($t('notes.deleteNpcConfirm')))) return
    persist({ ...data, npcs: data.npcs.filter(npc => npc.id !== id) })
    selectedNpcId = ''
  }
  const addPlace = () => {
    const place = { id: uuidv4(), name: '', description: '', notes: '' }
    search = ''
    persist({ ...data, places: [place, ...data.places] })
    selectedPlaceId = place.id
    section = 'places'
  }
  const updatePlace = (id, changes) => {
    const current = normalizedData($notesData)
    persist({ ...current, places: current.places.map(place => place.id === id ? { ...place, ...changes } : place) })
  }
  const deletePlace = async (id) => {
    if (!(await askConfirm($t('notes.deletePlaceConfirm')))) return
    persist({ ...data, places: data.places.filter(place => place.id !== id) })
    selectedPlaceId = ''
  }
  const matchesFilter = (item, query = search) => {
    const text = `${item.title || ''} ${item.type || ''} ${item.body || ''} ${item.name || ''} ${item.role || ''} ${item.location || ''} ${item.description || ''} ${item.notes || ''} ${(item.tags || []).map(tag => tag.name).join(' ')}`.toLocaleLowerCase()
    return !query.trim() || text.includes(query.trim().toLocaleLowerCase())
  }
</script>

<div class="notes-page notes-screen">
  <div class="notes-top card">
    <div>
      <div class="section-title">{$t('notes.title')}</div>
      <p class="notes-intro">{$t('notes.intro')}</p>
    </div>
    <div class="notes-tabs" role="tablist" aria-label={$t('notes.sections')}>
      <button class:active={section === 'journal'} role="tab" aria-selected={section === 'journal'} on:click={() => section = 'journal'}>{$t('notes.journal')}</button>
      <button class:active={section === 'npcs'} role="tab" aria-selected={section === 'npcs'} on:click={() => section = 'npcs'}>{$t('notes.npcs')}</button>
      <button class:active={section === 'places'} role="tab" aria-selected={section === 'places'} on:click={() => section = 'places'}>{$t('notes.places')}</button>
    </div>
    <div class="notes-tools">
      <input aria-label={$t('notes.search')} placeholder={$t('notes.search')} bind:value={search} />
    </div>
  </div>

  {#if section === 'journal'}
    <div class="notes-workspace">
      <aside class="notes-list card">
        <div class="notes-list-heading"><strong>{$t('notes.journal')}</strong><button class="btn btn-accent" on:click={addEntry}>+ {$t('notes.newEntry')}</button></div>
        {#if visibleEntries.length === 0}<p class="notes-empty">{$t('notes.noEntries')}</p>{/if}
        {#each visibleEntries as entry (entry.id)}
          <button class="notes-list-item" class:selected={selectedEntryId === entry.id} on:click={() => selectedEntryId = entry.id}>
            <strong>{entry.title || $t('notes.untitled')}</strong>
            <span>{$t(`notes.type_${entry.type || 'session'}`)}</span>
          </button>
        {/each}
      </aside>

      <section class="notes-editor card">
        {#if selectedEntry}
          <div class="notes-editor-heading"><h2>{selectedEntry.title || $t('notes.untitled')}</h2><button class="btn btn-danger" on:click={() => deleteEntry(selectedEntry.id)}>{$t('common.delete')}</button></div>
          <div class="notes-fields two-col">
            <div class="entry-type">
              <span class="field-label">{$t('notes.entryType')}</span>
              <Choice compact label={$t('notes.entryType')} value={selectedEntry.type || 'session'}
                options={['session', 'chapter', 'day'].map(value => ({ value, label: $t('notes.type_' + value) }))}
                on:change={event => updateEntry(selectedEntry.id, { type: event.detail })} />
            </div>
            <label>{$t('notes.entryTitle')}<input value={selectedEntry.title} on:change={e => updateEntry(selectedEntry.id, { title: e.target.value })} placeholder={selectedEntry.type === 'day' ? $t('notes.dayTitlePlaceholder') : selectedEntry.type === 'chapter' ? $t('notes.chapterTitlePlaceholder') : $t('notes.sessionTitlePlaceholder')} /></label>
            <label class="notes-wide">{$t('notes.body')}<span class="notes-mention-hint">{$t('notes.mentionHint')}</span><span class="notes-highlight-editor"><span class="notes-highlight-layer" bind:this={highlightLayer}>{#each mentionParts as part, i}{#if part.npcId || part.placeName}<button type="button" class="notes-npc-mention" aria-label={`${$t('notes.openMention')}: ${part.text}`} on:click={() => openMention(part)} title={$t('notes.openMention')}>{part.text}</button>{:else}<span aria-hidden="true">{part.text}</span>{/if}{/each}{selectedEntry.body.endsWith('\n') ? '\n' : ''}</span><textarea class="notes-highlight-input" aria-label={$t('notes.body')} rows="12" value={selectedEntry.body} on:input={e => onBodyInput(e, selectedEntry.id)} on:scroll={syncHighlightScroll} placeholder={$t('notes.bodyPlaceholder')}></textarea></span></label>
          </div>
        {:else}
          <div class="notes-empty-state"><h2>{$t('notes.noEntrySelected')}</h2><p>{$t('notes.createEntryHint')}</p><button class="btn btn-accent" on:click={addEntry}>+ {$t('notes.newEntry')}</button></div>
        {/if}
      </section>
    </div>
  {:else if section === 'npcs'}
    <div class="notes-workspace">
      <aside class="notes-list card">
        <div class="notes-list-heading"><strong>{$t('notes.npcs')}</strong><button class="btn btn-accent" on:click={addNpc}>+ {$t('notes.newNpc')}</button></div>
        {#if visibleNpcs.length === 0}<p class="notes-empty">{$t('notes.noNpcs')}</p>{/if}
        {#each visibleNpcs as npc (npc.id)}
          <button class="notes-list-item" class:selected={selectedNpcId === npc.id} on:click={() => selectedNpcId = npc.id}>
            <strong>{npc.name || $t('notes.unnamedNpc')}</strong><span>{npc.role || $t('notes.noRole')}{npc.location ? ` · ${npc.location}` : ''}</span>
          </button>
        {/each}
      </aside>

      <section class="notes-editor card">
        {#if selectedNpc}
          <div class="notes-editor-heading"><h2>{selectedNpc.name || $t('notes.unnamedNpc')}</h2><button class="btn btn-danger" on:click={() => deleteNpc(selectedNpc.id)}>{$t('common.delete')}</button></div>
          <div class="notes-fields two-col">
            <label>{$t('notes.npcName')}<input value={selectedNpc.name} on:change={e => updateNpc(selectedNpc.id, { name: e.target.value })} /></label>
            <label>{$t('notes.npcRole')}<input value={selectedNpc.role} on:change={e => updateNpc(selectedNpc.id, { role: e.target.value })} /></label>
            <label class="notes-wide">{$t('notes.npcLocation')}<input value={selectedNpc.location} on:change={e => updateNpc(selectedNpc.id, { location: e.target.value })} /></label>
            <label class="notes-wide">{$t('notes.npcNotes')}<textarea rows="10" value={selectedNpc.notes} on:change={e => updateNpc(selectedNpc.id, { notes: e.target.value })}></textarea></label>
          </div>
        {:else}
          <div class="notes-empty-state"><h2>{$t('notes.noNpcSelected')}</h2><p>{$t('notes.createNpcHint')}</p><button class="btn btn-accent" on:click={addNpc}>+ {$t('notes.newNpc')}</button></div>
        {/if}
      </section>
    </div>
  {:else}
    <div class="notes-workspace">
      <aside class="notes-list card">
        <div class="notes-list-heading"><strong>{$t('notes.places')}</strong><button class="btn btn-accent" on:click={addPlace}>+ {$t('notes.newPlace')}</button></div>
        {#if visiblePlaces.length === 0}<p class="notes-empty">{$t('notes.noPlaces')}</p>{/if}
        {#each visiblePlaces as place (place.id)}
          <button class="notes-list-item" class:selected={selectedPlaceId === place.id} on:click={() => selectedPlaceId = place.id}>
            <strong>{place.name || $t('notes.unnamedPlace')}</strong>{#if place.description}<span>{place.description}</span>{/if}
          </button>
        {/each}
      </aside>
      <section class="notes-editor card">
        {#if selectedPlace}
          <div class="notes-editor-heading"><h2>{selectedPlace.name || $t('notes.unnamedPlace')}</h2><button class="btn btn-danger" on:click={() => deletePlace(selectedPlace.id)}>{$t('common.delete')}</button></div>
          <div class="notes-fields two-col">
            <label>{$t('notes.placeName')}<input value={selectedPlace.name} on:change={e => updatePlace(selectedPlace.id, { name: e.target.value })} /></label>
            <label>{$t('notes.placeDescription')}<input value={selectedPlace.description} on:change={e => updatePlace(selectedPlace.id, { description: e.target.value })} /></label>
            <label class="notes-wide">{$t('notes.placeNotes')}<textarea rows="10" value={selectedPlace.notes} on:change={e => updatePlace(selectedPlace.id, { notes: e.target.value })}></textarea></label>
          </div>
        {:else}
          <div class="notes-empty-state"><h2>{$t('notes.noPlaceSelected')}</h2><p>{$t('notes.createPlaceHint')}</p><button class="btn btn-accent" on:click={addPlace}>+ {$t('notes.newPlace')}</button></div>
        {/if}
      </section>
    </div>
  {/if}
</div>

<div class="print-only notes-print">
  <h1>{$t('notes.title')}</h1>
  {#if data.entries.length}
    <section>
      <h2>{$t('notes.journal')}</h2>
      {#each data.entries as entry (entry.id)}
        <article>
          <h3>{entry.title || $t('notes.untitled')}</h3>
          <p class="notes-print-meta">{$t(`notes.type_${entry.type || 'session'}`)}</p>
          {#if entry.tags?.length}<p class="notes-print-meta">{#each entry.tags as tag, i}{#if i} · {/if}{$t(`notes.tagType_${tag.type}`)}: {tag.name}{/each}</p>{/if}
          <p class="notes-print-body">{entry.body}</p>
        </article>
      {/each}
    </section>
  {/if}
  {#if data.npcs.length}
    <section>
      <h2>{$t('notes.npcs')}</h2>
      {#each data.npcs as npc (npc.id)}
        <article><h3>{npc.name || $t('notes.unnamedNpc')}</h3>{#if npc.role}<p><strong>{$t('notes.npcRole')}:</strong> {npc.role}</p>{/if}{#if npc.location}<p><strong>{$t('notes.npcLocation')}:</strong> {npc.location}</p>{/if}<p class="notes-print-body">{npc.notes}</p></article>
      {/each}
    </section>
  {/if}
  {#if data.places.length}
    <section>
      <h2>{$t('notes.places')}</h2>
      {#each data.places as place (place.id)}
        <article><h3>{place.name || $t('notes.unnamedPlace')}</h3>{#if place.description}<p>{place.description}</p>{/if}<p class="notes-print-body">{place.notes}</p></article>
      {/each}
    </section>
  {/if}
</div>

<style>
  .notes-print { color: #111; font: 11pt/1.45 Arial, sans-serif; }
  .notes-print h1 { margin: 0 0 18px; font-size: 22pt; }
  .notes-print h2 { margin: 18px 0 8px; padding-bottom: 4px; border-bottom: 1px solid #888; font-size: 15pt; }
  .notes-print article { margin: 0 0 12px; break-inside: avoid; }
  .notes-print h3 { margin: 0 0 4px; font-size: 12pt; }
  .notes-print p { margin: 3px 0; white-space: pre-wrap; }
  .notes-print-meta { color: #555; font-size: 9pt; }
  .notes-print-body { margin-top: 6px !important; }
  @media print { .notes-screen { display: none !important; } }
</style>
