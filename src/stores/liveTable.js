import { get, writable } from 'svelte/store'
import { normalizeGrid } from '../lib/battleGrid.js'
import { seatView, tableView } from '../lib/liveTable.js'

const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), n => n.toString(16).padStart(2, '0')).join('')
const errors = { 4001: 'invalid', 4003: 'revoked', 4004: 'passwordError', 4005: 'busy', 1009: 'tooLarge' }

export function tableOrigin(value) {
  try {
    const url = new URL(value)
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password ||
        url.pathname !== '/' || url.search || url.hash || (location.protocol === 'https:' && url.protocol === 'http:')) return null
    return url.origin
  } catch { return null }
}

export function inviteDetails(value) {
  try {
    const url = new URL(value)
    const match = /^#tavolo=([a-f0-9]{48})$/.exec(url.hash)
    const origin = tableOrigin(url.origin)
    return match && origin ? { origin, key: match[1] } : null
  } catch { return null }
}

// Never replay an unacknowledged action. A fresh snapshot reconciles the
// client whether the previous command committed or was lost in transit.
function connection(origin, hello, status, receive) {
  let socket, retry, closed = false, established = false, delay = 750
  function send(data) {
    if (socket?.readyState !== WebSocket.OPEN) return false
    socket.send(JSON.stringify(data))
    return true
  }
  function connect() {
    status(established ? 'retrying' : 'connecting')
    try { socket = new WebSocket(origin.replace(/^http/, 'ws') + '/tavolo') }
    catch { status('offline'); return }
    const timer = setTimeout(() => socket.close(), 10000)
    socket.onopen = () => send(hello)
    socket.onmessage = event => {
      clearTimeout(timer)
      if (closed) return
      try {
        const data = JSON.parse(event.data)
        established = true
        delay = 750
        receive(data, send)
      } catch {
        socket.close(4001)
      }
    }
    socket.onclose = event => {
      clearTimeout(timer)
      if (closed) return
      if (errors[event.code]) return status(errors[event.code])
      if (!established) return status('offline')
      status('retrying')
      retry = setTimeout(connect, delay)
      delay = Math.min(delay * 2, 6000)
    }
  }
  connect()
  return { send, close(stop = false) {
    closed = true
    clearTimeout(retry)
    if (stop) send({ op: 'stop' })
    socket?.close()
  } }
}

export function createHost(record, command) {
  let storageKey = 'table.v1.' + record.id
  let config
  try { config = JSON.parse(sessionStorage.getItem(storageKey)) } catch { /* optional */ }
  let link
  const store = writable({ status: 'idle', tokens: {}, online: [], addresses: [],
    origin: config?.origin ?? (import.meta.env.VITE_TABLE_URL || location.origin) })
  function update(patch) { store.update(view => ({ ...view, ...patch })) }
  function publish(full = false) {
    if (!link || !config || get(store).status !== 'connected') return
    const state = record.encounter
    const tokens = {}
    const seats = state.participants.filter(p => p.team === 'hero').map(p => {
      const token = config.tokens[p.id] ?? newKey()
      tokens[p.id] = token
      return { id: p.id, token, profile: seatView(p, state) }
    })
    config.tokens = tokens
    try { sessionStorage.setItem(storageKey, JSON.stringify(config)) } catch { /* still works until reload */ }
    update({ tokens })
    link.send({ op: 'sync', version: record.revision, view: tableView(state), seats, ...(full && { grid: state.grid }) })
  }
  function start(origin, password = '') {
    link?.close()
    if (!config || config.origin !== origin) config = { key: newKey(), origin, tokens: {} }
    update({ origin, online: [], addresses: [], tokens: {} })
    link = connection(origin, { op: 'host', key: config.key, password },
      status => update({ status, online: [] }),
      (message, send) => {
        if (message.op === 'ready') {
          update({ status: 'connected', addresses: message.addresses })
          publish(true)
        } else if (message.op === 'presence') {
          update({ online: message.ids })
        } else if (message.op === 'command') {
          const reject = () => send({ op: 'reject', id: message.id })
          if (message.version !== record.revision || !config.tokens[message.id]) return reject()
          Promise.resolve(command(message)).then(ok => { if (!ok) reject() }, reject)
        }
      })
  }
  function stop() {
    link?.close(true)
    link = null
    config = null
    try { sessionStorage.removeItem(storageKey) } catch { /* optional */ }
    update({ status: 'idle', tokens: {}, online: [], addresses: [] })
  }
  if (config && tableOrigin(config.origin)) start(config.origin)
  return { subscribe: store.subscribe, start, stop,
    destroy: () => link?.close(),
    rotate(id) {
      if (!config?.tokens[id]) return
      config.tokens = { ...config.tokens, [id]: newKey() }
      publish()
    },
    commit(next) {
      if (next.id !== record.id) {
        // A conflict copy must not publish to the original table's guests.
        stop()
        storageKey = 'table.v1.' + next.id
      }
      record = next
      publish()
    },
  }
}

export function createGuest(onProfile = () => {}) {
  const store = writable({ status: 'idle' })
  let link, timeout
  function update(patch) { store.update(view => ({ ...view, ...patch })) }
  function join({ origin, key }) {
    link?.close()
    clearTimeout(timeout)
    store.set({ status: 'connecting' })
    link = connection(origin, { op: 'join', key },
      status => { clearTimeout(timeout); update({ status, pending: false }) },
      message => {
        clearTimeout(timeout)
        if (message.op === 'paused') return update({ status: 'paused', pending: false })
        if (message.op === 'rejected') return update({ pending: false, error: 'rejected' })
        if (message.op !== 'state') return
        const { state, version, id, profile } = message
        const grid = message.grid ? normalizeGrid(message.grid) : get(store).state?.grid
        if (!grid || !Array.isArray(state?.participants) || !state.participants.some(p => p.id === id) ||
            !Array.isArray(profile?.attacks)) throw new Error('Invalid table state')
        const participants = state.participants.map(p => p.id === id ? { ...p, ...profile } : p)
        const owner = origin + '/' + id
        onProfile(owner, profile)
        store.set({ status: 'connected', owner, id, version, state: { ...state, grid, participants } })
      })
  }
  function send(kind, values = {}) {
    const current = get(store)
    if (current.status !== 'connected' || current.pending) return
    if (!link.send({ ...values, op: 'action', kind, version: current.version })) return
    update({ pending: true, error: '' })
    timeout = setTimeout(() => update({ pending: false, error: 'timeout' }), kind === 'offer' ? 90000 : 12000)
  }
  return { subscribe: store.subscribe, join, send,
    clearError() { update({ error: '' }) },
    destroy() { clearTimeout(timeout); link?.close() },
  }
}
