// Static app and transient WebSocket relay. The Master browser owns the
// encounter, dice and durable storage. Never cache character sheets here.
import { createServer } from 'node:http'
import { createServer as createSecureServer } from 'node:https'
import { readFileSync, readdirSync } from 'node:fs'
import { extname, join, relative, sep } from 'node:path'
import { networkInterfaces } from 'node:os'
import { pathToFileURL } from 'node:url'
import { WebSocket, WebSocketServer } from 'ws'

const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.png': 'image/png', '.webp': 'image/webp',
  '.txt': 'text/plain', '.md': 'text/markdown',
}
const validKey = key => typeof key === 'string' && /^[a-f0-9]{48}$/.test(key)
const maxBytes = 2 * 1024 * 1024
const send = (socket, data) => {
  if (socket?.readyState !== WebSocket.OPEN) return
  if (socket.bufferedAmount > 2 * maxBytes) return socket.terminate()
  socket.send(JSON.stringify(data))
}

export function localAddresses(port) {
  return Object.values(networkInterfaces()).flat().filter(a => a.family === 'IPv4' && !a.internal)
    .map(a => 'http://' + a.address + ':' + port)
}

function staticApp(root) {
  const files = new Map()
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !types[extname(entry.name)]) continue
    const path = join(entry.parentPath, entry.name)
    files.set('/' + relative(root, path).split(sep).join('/'), path)
  }
  if (!files.has('/index.html')) throw new Error('Build missing. Run npm run build first.')
  return (req, res) => {
    const name = req.url.split('?')[0]
    const path = files.get(name === '/' ? '/index.html' : name)
    if (!path || !['GET', 'HEAD'].includes(req.method)) return res.writeHead(404).end()
    try {
      const file = readFileSync(path)
      res.writeHead(200, {
        'Content-Type': types[extname(path)], 'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
        'X-Frame-Options': 'DENY',
      })
      res.end(file)
    } catch { res.writeHead(404).end() }
  }
}

export function createTableServer({ root = 'dist', password = '', origins = [], tls, grace = 90000 } = {}) {
  const serve = staticApp(root)
  const server = tls ? createSecureServer(tls, serve) : createServer(serve)
  const ws = new WebSocketServer({ noServer: true, maxPayload: maxBytes, perMessageDeflate: false })
  const rooms = new Map()
  const invites = new Map()

  server.on('upgrade', (req, socket, head) => {
    const origin = req.headers.origin
    // An explicit list also supports a static frontend on another origin.
    const allowed = origins.length ? origins.includes(origin)
      : origin === (tls ? 'https://' : 'http://') + req.headers.host
    if (req.url !== '/tavolo' || !allowed || ws.clients.size >= 256) return socket.destroy()
    ws.handleUpgrade(req, socket, head, client => ws.emit('connection', client, req))
  })

  function presence(room) {
    send(room.host, { op: 'presence', ids: [...room.seats.values()].filter(s => s.client).map(s => s.id) })
  }
  function dropSeat(seat) {
    invites.delete(seat.token)
    seat.client?.close(4003, 'revoked')
    seat.client = null
  }
  function retire(room) {
    clearTimeout(room.timer)
    rooms.delete(room.key)
    for (const seat of room.seats.values()) dropSeat(seat)
    room.seats.clear()
    room.host?.close(1000)
    room.host = null
  }
  function snapshot(seat, full = false) {
    const { room, client } = seat
    if (!client) return
    if (!room.host || !room.view) return send(client, { op: 'paused' })
    send(client, { op: 'state', version: room.version, id: seat.id, state: room.view,
      profile: seat.profile, ...(full && { grid: room.grid }) })
  }
  function publish(room, data) {
    if (!data.view || typeof data.version !== 'string' || !(data.grid || room.grid) ||
        !Array.isArray(data.seats) || data.seats.length > 128) return false
    const ids = new Set()
    const keys = new Set()
    for (const seat of data.seats) {
      if (!validKey(seat?.token) || typeof seat.id !== 'string' || ids.has(seat.id) || keys.has(seat.token)) return false
      const old = invites.get(seat.token)
      if (old && (old.room !== room || old.id !== seat.id)) return false
      ids.add(seat.id)
      keys.add(seat.token)
    }
    for (const [id, seat] of room.seats) {
      if (!keys.has(seat.token)) {
        dropSeat(seat)
        room.seats.delete(id)
      }
    }
    room.pending = null
    room.version = data.version
    room.view = data.view
    if (data.grid) room.grid = data.grid
    for (const { id, token, profile } of data.seats) {
      const seat = room.seats.get(id) ?? { room, token, id }
      seat.profile = profile
      room.seats.set(id, seat)
      invites.set(token, seat)
      snapshot(seat, !!data.grid)
    }
    presence(room)
    return true
  }

  ws.on('connection', (socket, req) => {
    let room, seat
    let windowStart = Date.now(), count = 0
    const handshake = setTimeout(() => socket.close(4001, 'timeout'), 8000)
    socket.alive = true
    socket.on('error', () => socket.terminate())
    socket.on('pong', () => { socket.alive = true })
    socket.on('close', () => {
      clearTimeout(handshake)
      if (seat?.client === socket) {
        seat.client = null
        presence(seat.room)
      }
      if (room?.host === socket) {
        room.host = null
        for (const member of room.seats.values()) send(member.client, { op: 'paused' })
        room.timer = setTimeout(() => retire(room), grace)
      }
    })
    socket.on('message', (buffer, binary) => {
      if (Date.now() - windowStart >= 1000) { count = 0; windowStart = Date.now() }
      if (binary || ++count > 35 || (!room && buffer.length > 98304)) return socket.close(4001, 'limit')
      let data
      try { data = JSON.parse(buffer.toString()) } catch { return socket.close(4001, 'invalid') }
      if (!data || typeof data.op !== 'string') return socket.close(4001, 'invalid')
      if (!room && !seat) {
        clearTimeout(handshake)
        if (!validKey(data.key)) return socket.close(4001, 'invalid')
        if (data.op === 'host') {
          if (password && data.password !== password) return socket.close(4004, 'password')
          room = rooms.get(data.key)
          if (room?.host || (!room && rooms.size >= 64)) return socket.close(4005, 'busy')
          room ??= { key: data.key, seats: new Map() }
          clearTimeout(room.timer)
          room.host = socket
          room.view = null
          rooms.set(room.key, room)
          const local = !tls && ['::1', '127.0.0.1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
            && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.origin)
          return send(socket, { op: 'ready', addresses: local ? localAddresses(server.address().port) : [] })
        }
        if (data.op !== 'join' || !invites.has(data.key)) return socket.close(4003, 'unknown')
        seat = invites.get(data.key)
        if (seat.client?.readyState === WebSocket.OPEN) return socket.close(4005, 'busy')
        seat.client = socket
        presence(seat.room)
        return snapshot(seat, true)
      }
      if (room?.host === socket) {
        if (data.op === 'stop') return retire(room)
        if (data.op === 'sync' && publish(room, data)) return
        if (data.op === 'reject') {
          if (room.pending === data.id) room.pending = null
          return send(room.seats.get(data.id)?.client, { op: 'rejected' })
        }
        return socket.close(4001, 'invalid')
      }
      // Never use a player-provided identity, roll, destination cost or damage.
      const current = seat?.room
      if (seat?.client !== socket || !current?.host || !current.view || data.version !== current.version ||
          current.view.finished || current.pending || data.op !== 'action') return send(socket, { op: 'rejected' })
      const { kind, cell, target, attack, profile } = data
      const command = { op: 'command', kind, id: seat.id, version: current.version }
      if (current.view.interrupt) {
        if (kind !== 'react' || seat.id !== current.view.interrupt.id || !Number.isSafeInteger(data.index) ||
            data.index < -1 || data.index >= (seat.profile.responseOptions?.length ?? 0)) return send(socket, { op: 'rejected' })
        command.index = data.index
      } else if (kind === 'offer' && !current.view.round) command.profile = profile
      else if (kind === 'grip' && (!current.view.round || seat.id === current.view.activeId) &&
          ['draw', 'stow', 'drop', 'pickup', 'keep', 'return', 'give', 'don', 'doff', 'cancelArmor'].includes(data.operation)) {
        command.operation = data.operation
        if (data.operation === 'give') {
          if (typeof target !== 'string' || target.length > 64 || !Number.isSafeInteger(data.amount) ||
              data.amount < 1) return send(socket, { op: 'rejected' })
          command.target = target
          command.amount = data.amount
        }
        if (['right', 'left'].includes(data.side)) command.side = data.side
        if (Number.isSafeInteger(data.slot)) command.slot = data.slot
        if (typeof data.object === 'string' && data.object.length <= 64) command.object = data.object
      }
      else if (seat.id !== current.view.activeId) return send(socket, { op: 'rejected' })
      else if (kind === 'disengage') command.bonus = data.bonus === true
      else if (kind === 'aid' && typeof target === 'string' && Number.isSafeInteger(data.index) &&
          Number.isSafeInteger(data.amount)) {
        Object.assign(command, { target, index: data.index, amount: data.amount })
      } else if (kind === 'use' && Number.isSafeInteger(data.index) && Number.isSafeInteger(data.amount)) {
        command.index = data.index
        command.amount = data.amount
      } else if (kind === 'escape' && Number.isInteger(data.index)) command.index = data.index
      else if (kind === 'cast' && Number.isInteger(data.index) && Number.isInteger(data.payment) &&
          Array.isArray(data.cells) && data.cells.length <= 32 && data.cells.every(Number.isInteger)) {
        Object.assign(command, { index: data.index, payment: data.payment, cells: data.cells })
        if (typeof data.damageType === 'string' && data.damageType.length <= 16) command.damageType = data.damageType
      } else if (kind === 'technique' && typeof data.move === 'string' && data.move.length <= 48) {
        command.move = data.move
        if (data.free === true) command.free = true
        if (data.self === true) command.self = true
        if (Number.isInteger(attack)) command.attack = attack
        if (Number.isInteger(cell)) command.cell = cell
      } else if (kind === 'move' && Number.isInteger(cell)) command.cell = cell
      else if (kind === 'attack' && Number.isInteger(attack) && typeof target === 'string') {
        command.target = target
        command.attack = attack
      } else if (!['next', 'stand', 'releaseFocus', 'extendRage'].includes(kind)) return send(socket, { op: 'rejected' })
      // Only one transition can commit against a particular revision.
      // The Master releases this lock by publishing or rejecting it.
      current.pending = seat.id
      send(current.host, command)
    })
  })

  const heartbeat = setInterval(() => {
    for (const socket of ws.clients) {
      if (!socket.alive) socket.terminate()
      else { socket.alive = false; socket.ping() }
    }
  }, 15000)
  heartbeat.unref()
  function stop() {
    clearInterval(heartbeat)
    for (const room of rooms.values()) retire(room)
    for (const client of ws.clients) client.terminate()
    ws.close()
    return new Promise(resolve => server.close(resolve))
  }
  return { server, stop }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { PORT, HOST, TABLE_PASSWORD, TABLE_ORIGINS, TLS_KEY, TLS_CERT } = process.env
  const port = Number(PORT ?? 8787)
  const tls = TLS_KEY || TLS_CERT ? { key: readFileSync(TLS_KEY), cert: readFileSync(TLS_CERT) } : null
  const origins = TABLE_ORIGINS?.split(',').map(o => new URL(o.trim()).origin) ?? []
  const { server, stop } = createTableServer({ tls, origins, password: TABLE_PASSWORD })
  server.listen(port, HOST || '0.0.0.0', () => {
    console.log('Tavolo · ' + (tls ? 'https' : 'http') + '://localhost:' + port)
    if (!tls && !HOST) for (const url of localAddresses(port)) console.log('LAN · ' + url)
  })
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
}
