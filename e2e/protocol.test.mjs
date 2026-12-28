import assert from 'node:assert/strict'
import { test } from 'node:test'
import { once } from 'node:events'
import WebSocket from 'ws'
import { createTableServer } from '../scripts/table.mjs'

async function relay(t) {
  const { server, stop } = createTableServer({ password: 'test-only', origins: ['https://app.test'] })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(stop)
  const url = 'ws://127.0.0.1:' + server.address().port + '/tavolo'
  async function connect(origin = 'https://app.test') {
    const socket = new WebSocket(url, { origin })
    await once(socket, 'open')
    return socket
  }
  const receive = socket => once(socket, 'message').then(([data]) => JSON.parse(data.toString()))
  function request(socket, body, recipient = socket) {
    const message = receive(recipient)
    socket.send(JSON.stringify(body))
    return message
  }
  return { connect, request, receive }
}

test('Tavolo rifiuta origini, identità, turni e revisioni non validi e separa i profili', { timeout: 8000 }, async t => {
  const { connect, request, receive } = await relay(t)
  await assert.rejects(connect('https://unlisted.test'))
  const key = 'a'.repeat(48), token = 'b'.repeat(48), other = 'c'.repeat(48)
  const denied = await connect()
  denied.send(JSON.stringify({ op: 'host', key }))
  assert.equal((await once(denied, 'close'))[0], 4004)
  const host = await connect()
  assert.equal((await request(host, { op: 'host', key, password: 'test-only' })).op, 'ready')
  const sync = { op: 'sync', version: 'v1', view: { activeId: 'other', round: 1 },
    seats: [{ id: 'hero', token, profile: { ac: 11 } }, { id: 'other', token: other, profile: { ac: 19 } }] }
  await request(host, { ...sync, grid: { size: 12 } })
  const guest = await connect()
  const presence = receive(host)
  assert.deepEqual(await request(guest, { op: 'join', key: token }), { op: 'state', version: 'v1',
    state: sync.view, id: 'hero', grid: { size: 12 }, profile: { ac: 11 } })
  assert.deepEqual((await presence).ids, ['hero'])
  const action = { op: 'action', kind: 'move', cell: 14, version: 'v1', id: 'other', spent: 0 }
  const reject = async body => assert.deepEqual(await request(guest, body), { op: 'rejected' })
  await reject(action)
  await reject({ ...sync, op: 'sync' })
  async function publish(version) {
    const state = receive(guest)
    await request(host, { ...sync, version, view: { activeId: 'hero', round: 1 } })
    const update = await state
    assert.equal(update.version, version)
    assert.equal(update.grid, undefined)
  }
  await publish('v2')
  await reject(action)
  action.version = 'v2'
  assert.deepEqual(await request(guest, action, host),
    { op: 'command', kind: 'move', cell: 14, version: 'v2', id: 'hero' })
  await reject(action)
  await publish('v3')
  await reject(action)
  const attack = { ...action, kind: 'attack', version: 'v3', target: 'other', attack: 0, damage: 999 }
  assert.deepEqual(await request(guest, attack, host),
    { op: 'command', kind: 'attack', attack: 0, target: 'other', id: 'hero', version: 'v3' })
  assert.deepEqual(await request(host, { op: 'reject', id: 'hero' }, guest), { op: 'rejected' })
  assert.equal((await request(guest, attack, host)).kind, 'attack')
  const updated = receive(guest)
  sync.seats[0].profile.responseOptions = [{ key: 'opportunity' }]
  await request(host, { ...sync, version: 'v4', view: { activeId: 'other', round: 1, interrupt: { id: 'hero' } } })
  await updated
  await reject({ ...action, version: 'v4' })
  const reply = { ...action, version: 'v4', kind: 'react', index: 0, target: 'other', damage: 999 }
  await reject({ ...reply, index: 1 })
  assert.deepEqual(await request(guest, reply, host), { op: 'command', version: 'v4', id: 'hero', kind: 'react', index: 0 })
  await reject(reply)
  host.send(JSON.stringify({ op: 'stop' }))
  assert.equal((await once(guest, 'close'))[0], 4003)
})

test('il ritorno del Master dopo un comando in sospeso richiede un nuovo stato e scarta la vecchia revisione', { timeout: 8000 }, async t => {
  const { connect, request, receive } = await relay(t)
  const hello = { op: 'host', key: 'a'.repeat(48), password: 'test-only' }
  const token = 'b'.repeat(48)
  const state = { op: 'sync', version: 'v1', view: { round: 1, activeId: 'hero' },
    seats: [{ id: 'hero', token, profile: { ac: 15 } }], grid: { size: 12 } }
  const host = await connect()
  assert.equal((await request(host, hello)).op, 'ready')
  await request(host, state)
  const guest = await connect()
  const presence = receive(host)
  assert.equal((await request(guest, { op: 'join', key: token })).version, 'v1')
  await presence
  const next = { op: 'action', version: 'v1', kind: 'next' }
  assert.equal((await request(guest, next, host)).kind, 'next')
  const paused = receive(guest)
  host.close()
  assert.deepEqual(await paused, { op: 'paused' })
  assert.deepEqual(await request(guest, next), { op: 'rejected' })
  const resumed = await connect()
  assert.equal((await request(resumed, hello)).op, 'ready')
  assert.deepEqual(await request(guest, next), { op: 'rejected' })
  const update = receive(guest)
  assert.deepEqual(await request(resumed, { ...state, version: 'v2' }), { op: 'presence', ids: ['hero'] })
  assert.deepEqual(await update, { op: 'state', version: 'v2', id: 'hero',
    profile: { ac: 15 }, state: state.view, grid: state.grid })
  assert.deepEqual(await request(guest, next), { op: 'rejected' })
  assert.deepEqual(await request(guest, { ...next, version: 'v2' }, resumed),
    { op: 'command', version: 'v2', kind: 'next', id: 'hero' })
})
