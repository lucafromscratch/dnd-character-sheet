import { get, writable } from 'svelte/store'
import { canUndoCombat, combatChange } from '../lib/combat.js'

const tabs = ['abilities', 'combat', 'spells', 'inventory', 'features', 'biography', 'notes', 'encyclopedia']
const panels = ['action', 'bonus', 'reaction', 'special', 'hands', 'conditions']
const key = id => 'dnd-character-sheet.turn-view.v1.' + id

function restore(c) {
  const panel = c.combat?.waiting ? 'reaction' : 'action'
  const defaults = { tab: c.combat ? 'combat' : 'abilities', panel, compact: true, spells: false }
  if (!c.combat) return defaults
  try {
    const saved = JSON.parse(sessionStorage.getItem(key(c.meta.id)))
    if (!saved) return defaults
    return {
      tab: tabs.includes(saved.tab) ? saved.tab : defaults.tab,
      panel: panels.includes(saved.panel) && !(c.combat.waiting && ['action', 'bonus'].includes(saved.panel))
        ? saved.panel : panel,
      compact: saved.compact !== false,
      spells: saved.spells === true,
    }
  } catch { return defaults }
}

// Owned by CharacterWorkspace, so changing tabs never destroys undo. Only view preferences
// belong in sessionStorage. Opening a menu must not write a character revision.
export function createCombatSession(character, updateCharacter) {
  const ui = writable()
  let owner
  let fighting = false
  let view
  let history = []

  function display(changes, remember = true) {
    view = { ...view, ...changes }
    ui.set({ ...view, canUndo: !!history.length, undoMap: history.at(-1)?.map })
    if (!remember || !owner) return
    try {
      if (fighting) sessionStorage.setItem(key(owner), JSON.stringify(view))
      else sessionStorage.removeItem(key(owner))
    } catch { /* optional navigation preferences */ }
  }

  const destroy = character.subscribe(c => {
    const id = c?.meta.id
    const active = !!c?.combat
    const changed = id !== owner
    const boundary = fighting !== active
    owner = id
    fighting = active
    if (changed || !view || boundary) {
      history = []
      const next = c ? restore(c) : { tab: 'abilities', panel: 'action', compact: true, spells: false }
      if (!changed && view) next.tab = active ? 'combat' : view.tab
      display(next, !!c)
    } else if (history.length && !canUndoCombat(c, history.at(-1))) {
      // Ignore unrelated changes, but never rewind fields changed elsewhere.
      history = []
      display({}, false)
    }
  })

  function selectTab(tab) {
    if (tabs.includes(tab) && view.tab !== tab) display({ tab })
  }

  function selectPanel(panel, spells = false) {
    if (!fighting || !panels.includes(panel)) return
    if (get(character).combat.waiting && ['action', 'bonus'].includes(panel)) return
    display({ panel, compact: true, spells })
  }

  function apply(id, input) {
    const c = get(character)
    if (!c) return false
    const change = combatChange(c, id, input)
    if (!change) return false
    if (c.combat && id !== 'finish') {
      const map = !!input?.map || ['paint', 'place', 'expandGrid', 'gridMove', 'loadGrid'].includes(id)
      history = [...history.slice(-39), { ...change, map, panel: view.panel, spells: view.spells }]
    }
    updateCharacter(change.patch)
    const panel = id === 'end' ? 'reaction' : id === 'next' ? 'action' : view.panel
    const spells = view.spells && !['next', 'end'].includes(id)
    display({ panel, spells }, panel !== view.panel || spells !== view.spells)
    return true
  }

  function undo() {
    const last = history.at(-1)
    if (!last || !canUndoCombat(get(character), last)) return false
    history = history.slice(0, -1)
    updateCharacter(last.before)
    display({ panel: last.panel, spells: last.spells })
    return true
  }

  return { subscribe: ui.subscribe, destroy, selectTab, selectPanel, apply, undo,
    toggleCompact: () => display({ compact: !view.compact }) }
}
