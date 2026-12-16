import { writable } from 'svelte/store'

const STORAGE_KEY = 'dnd-sheet-distance-unit'

const initialUnit = () => {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'ft' ? 'ft' : 'm'
  } catch {
    return 'm'
  }
}

export const distanceUnit = writable(initialUnit())

distanceUnit.subscribe(unit => {
  try {
    localStorage.setItem(STORAGE_KEY, unit)
  } catch {
    // The selected unit still works for this session when storage is unavailable.
  }
})
