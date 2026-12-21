<script>
  import { tick } from 'svelte'
  import { t, format } from '../../i18n/index.js'
  import { fold, suggestionAt } from '../../lib/journal.js'
  import Icon from './JournalIcon.svelte'

  export let node
  export let index
  export let change
  export let openTargets
  export let createProfile

  let input
  let layer
  let menu
  let token = null
  let active = 0
  let top = 0

  export function reveal(key) {
    const i = node.hits.findIndex(hit => hit.targets.some(target => target.key === key))
    if (i < 0) return
    measure()
    const mention = layer.querySelectorAll('.mention')[i]
    const y = mention.getBoundingClientRect().top - input.getBoundingClientRect().top
    input.scrollTop = Math.max(0, y - input.clientHeight / 3)
    sync()
    mention.focus({ preventScroll: true })
  }

  $: lastHit = node.hits.at(-1)
  $: options = suggestions(token, index, node, $t)

  function suggestions(token, index, node, t) {
    if (!token) return []
    const { query, notesOnly } = token
    const sources = notesOnly ? index.entries : [...index.npcs, ...index.places, ...index.entries]
    const term = fold(query)
    const rank = n => fold(n.label) === term ? 0 : fold(n.label).startsWith(term) ? 1 : 2
    const results = sources.filter(n => n.key !== node.key && (n.kind === 'entries'
      ? fold(n.label + ' ' + n.meta).includes(term)
      : n.item.name?.trim() && fold(n.label).includes(term)))
    if (term) results.sort((a, b) => rank(a) - rank(b))
    if (!notesOnly && query) {
      for (const kind of ['npcs', 'places']) {
        if (results.some(n => n.kind === kind && fold(n.label) === term)) continue
        const type = t(kind === 'npcs' ? 'notes.newNpc' : 'notes.newPlace')
        results.push({ kind, create: true, label: format(t('notes.newMention'), { type, name: query }) })
      }
    }
    return results
  }

  function sync() {
    layer.scrollTop = input.scrollTop
    layer.scrollLeft = input.scrollLeft
  }

  // Match the native textarea's line wrapping, including its scrollbar.
  function measure() {
    layer.style.width = input.clientWidth + 'px'
    sync()
  }
  function observe(el) {
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return { destroy: () => observer.disconnect() }
  }

  function caretTop(offset) {
    const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT)
    let text
    while ((text = walker.nextNode())) {
      if (text.length >= offset) {
        const range = document.createRange()
        range.setStart(text, Math.max(0, offset - 1))
        range.setEnd(text, offset)
        return range.getBoundingClientRect().bottom - input.getBoundingClientRect().top + 5
      }
      offset -= text.length
    }
    return 40
  }

  async function edit(event) {
    const { value, selectionStart } = input
    change({ body: value })
    active = 0
    token = event.isComposing ? null : suggestionAt(value, selectionStart)
    await tick()
    if (!input) return
    measure()
    if (token && menu) {
      menu.scrollTop = 0
      const y = caretTop(selectionStart)
      const bottom = input.getBoundingClientRect().top + y
      top = bottom + menu.offsetHeight > window.innerHeight - 60 && bottom > menu.offsetHeight + 50
        ? y - menu.offsetHeight - 36 : y
    }
  }

  async function insert(option) {
    if (!option || !token) return
    const { start, end, query } = token
    const fields = {}
    let label = option.create ? query : option.label
    if (option.kind === 'entries') {
      const fallback = option.item.type === 'session' && option.item.number
        ? $t('notes.type_session') + ' ' + option.item.number : option.meta
      label = option.item.title.replace(/[\[\]]/g, '').trim() || fallback
      // Disambiguate two selected notes with the same title.
      const refs = node.item.references
      const base = label
      let i = 1
      while (refs.some(r => fold(r.label) === fold(label) && r.id !== option.item.id)) label = base + ' · ' + ++i
      fields.references = [...refs, { label, id: option.item.id }]
      label = '[[' + label + ']]'
    }
    const after = input.value.slice(end)
    const suffix = after && /^[\s,.:;!?]/.test(after) ? '' : ' '
    fields.body = input.value.slice(0, start) + label + suffix + after
    const position = start + label.length + suffix.length
    token = null
    if (option.create) createProfile(option.kind, query, fields)
    else change(fields)
    await tick()
    input.focus({ preventScroll: true })
    input.setSelectionRange(position, position)
    measure()
  }

  async function keys(event) {
    if (!token || event.isComposing) return
    if (event.key === 'Escape') {
      event.preventDefault()
      token = null
    } else if (options.length && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault()
      active = (active + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length
      await tick()
      menu.children[active]?.scrollIntoView({ block: 'nearest' })
    } else if (options.length && event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      insert(options[active])
    } else if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Tab'].includes(event.key)) token = null
  }
</script>

<div class="writing">
  <textarea bind:this={input} use:observe value={node.item.body} aria-label={$t('notes.body')}
    aria-describedby="journal-help" placeholder={$t('notes.bodyPlaceholder')}
    aria-controls={options.length ? 'journal-options' : undefined}
    aria-activedescendant={options.length ? 'journal-option-' + active : undefined}
    on:input={edit} on:keydown={keys} on:scroll={sync} on:click={() => token = null}
    on:blur={() => token = null}></textarea>
  <div class="layer" bind:this={layer}>{#each node.hits as hit, i}<span aria-hidden="true">{node.item.body.slice(i ? node.hits[i-1].offset + node.hits[i-1].text.length : 0, hit.offset)}</span><span
    class="mention" data-kind={hit.targets[0]?.kind} tabindex="0" role="link"
    title={hit.targets.map(n => n.label).join(' · ')}
    on:click={() => openTargets(hit.targets)}
    on:keydown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openTargets(hit.targets) } }}
    >{hit.text}</span>{/each}<span aria-hidden="true">{node.item.body.slice(lastHit ? lastHit.offset + lastHit.text.length : 0)}{node.item.body.endsWith('\n') ? '\n' : ''}</span></div>
  {#if options.length}
    <div class="suggestions card" id="journal-options" bind:this={menu} style:top={top + 'px'} role="listbox" aria-label={$t('notes.suggestions')}>
      {#each options as option, i}
        <button role="option" aria-selected={i === active} id={'journal-option-' + i} tabindex="-1"
          data-kind={option.kind} class:active={i === active} on:mousedown|preventDefault on:click={() => insert(option)}>
          <Icon name={option.create ? 'add' : option.kind} />
          <span>{option.label}{#if option.meta}<small>{option.meta}</small>{/if}</span>
        </button>
      {/each}
    </div>
  {/if}
</div>
<p id="journal-help">{$t('notes.mentionHint')}</p>

<style>
  .writing { position: relative; }
  textarea, .layer {
    display: block; margin: 0; padding: 10px 0; width: 100%; border: 0; border-radius: 0;
    font: 400 16px/1.8 var(--font-body); font-kerning: none; font-variant-ligatures: none;
    white-space: pre-wrap; overflow-wrap: anywhere; tab-size: 4; letter-spacing: normal;
  }
  textarea {
    min-height: 220px; height: clamp(270px, 42dvh, 640px); resize: vertical; color: var(--text);
    background: transparent; caret-color: var(--text); outline-offset: 5px;
  }
  textarea:focus-visible { outline: none; }
  .writing:focus-within { box-shadow: inset 0 -2px color-mix(in srgb, var(--accent) 50%, transparent); }
  textarea::placeholder { color: var(--text-muted); opacity: .9; }
  .layer { position: absolute; inset: 0 auto 0 0; pointer-events: none; overflow: hidden; color: transparent; }
  .mention {
    pointer-events: auto; cursor: pointer; color: var(--tone); text-decoration: underline;
    text-decoration-color: color-mix(in srgb, var(--tone) 52%, transparent); text-underline-offset: 3px;
    background: color-mix(in srgb, var(--tone) 9%, var(--surface)); border-radius: 3px;
    -webkit-box-decoration-break: clone; box-decoration-break: clone;
  }
  /* The native caret and selection must remain visible beneath a highlighted name. */
  textarea:focus + .layer .mention {
    color: transparent;
    background: color-mix(in srgb, var(--tone) 12%, transparent);
    text-decoration-color: var(--tone);
  }
  .mention:is(:hover, :focus) { outline: 2px solid var(--tone); outline-offset: 1px; }
  .suggestions {
    position: absolute; z-index: 5; left: 0; width: min(100%, 360px); max-height: min(216px, 34dvh);
    overflow: auto; padding: 5px; box-shadow: 0 5px 25px #0002; overscroll-behavior: contain;
  }
  .suggestions button {
    display: flex; width: 100%; align-items: center; gap: 10px; text-align: left; min-height: 42px;
    border: 0; border-radius: var(--radius-sm); background: transparent; padding: 8px; cursor: pointer;
    color: var(--tone); font: 600 14px var(--font-body); overflow-wrap: anywhere;
  }
  .suggestions button:is(.active, :hover) { background: var(--selected-bg); }
  small { display: block; color: var(--text-muted); font-weight: 400; }
  p { color: var(--text-muted); font-size: 12px; line-height: 1.55; margin: 10px 0 0; }
  @media (max-width: 600px) { textarea { height: 34dvh; } }
</style>
