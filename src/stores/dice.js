import { writable } from 'svelte/store'
import { getContext, setContext } from 'svelte'

const key = Symbol('dice')
export const useDice = () => getContext(key)

// Keep pending callbacks and recent rolls scoped to this workspace. Rolling
// is a preview, never a character mutation or an entry in the undo stack.
export function createDice() {
  const request = writable(null)
  const history = writable([])
  setContext(key, options => request.set(options))
  return { request, history }
}

const storageKey = 'dnd-sheet-dice-motion'
function initialMotion() {
  try { return localStorage.getItem(storageKey) !== 'off' } catch { return true }
}
export const diceMotion = writable(initialMotion())
diceMotion.subscribe(on => {
  try { localStorage.setItem(storageKey, on ? 'on' : 'off') } catch { /* session only */ }
})
