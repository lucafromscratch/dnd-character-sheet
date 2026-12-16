import { writable } from 'svelte/store'

// Sostituisce window.confirm / window.alert con una modale dell'app.
// Un solo dialogo alla volta: una nuova richiesta chiude la precedente (risolta come "annulla").
export const dialogState = writable(null)

let resolver = null
const settle = (value) => {
  const done = resolver
  resolver = null
  dialogState.set(null)
  done?.(value)
}

const open = (state) => new Promise((resolve) => {
  resolver?.(false)
  resolver = resolve
  dialogState.set(state)
})

export const askConfirm = (message, { danger = true, confirmLabel = '' } = {}) =>
  open({ kind: 'confirm', message, danger, confirmLabel })

export const showNotice = (message) => open({ kind: 'notice', message }).then(() => undefined)

export const resolveDialog = settle
