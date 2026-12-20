import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSocket } from '../src/realtime/socket.ts'

class Connection {
  readyState = 0
  listeners = new Map()
  addEventListener(event, callback) { this.listeners.set(event, callback) }
  emit(event, payload) { this.listeners.get(event)?.(payload) }
  close() { this.readyState = 3; this.emit('close') }
  send(packet) { this.sent = JSON.parse(packet) }
}

test('reconnect backs off, renews single-use tickets and stops on logout', async () => {
  const queued = []
  const opened = []
  const states = []
  const packets = []
  let tickets = 0
  const socket = createSocket({
    url: 'wss://example.test/dev',
    async ticket() { return { ticket: `ticket-${++tickets}` } },
    connect(url) { const wire = new Connection(); opened.push({ url, wire }); return wire },
    onStatus(state) { states.push(state) },
    onOpen() {},
    onEvent(packet) { packets.push(packet) },
    wait(callback, delay) { queued.push({ callback, delay }); return callback },
    clear(callback) { const index = queued.findIndex(item => item.callback === callback); if (index !== -1) queued.splice(index, 1) },
    random: () => 0.5,
  })
  await socket.open()
  assert.equal(new URL(opened[0].url).searchParams.get('ticket'), 'ticket-1')
  opened[0].wire.close()
  assert.equal(queued[0].delay, 500)
  queued.shift().callback()
  await Promise.resolve()
  opened[1].wire.close()
  assert.equal(queued[0].delay, 1000)
  queued.shift().callback()
  await Promise.resolve()
  const last = opened[2]
  assert.equal(new URL(last.url).searchParams.get('ticket'), 'ticket-3')
  last.wire.readyState = 1
  last.wire.emit('open')
  last.wire.emit('message', { data: '{"type":"notification.created"}' })
  assert.equal(socket.send({ action: 'presence' }), true)
  assert.deepEqual(last.wire.sent, { action: 'presence' })
  assert.equal(states.at(-1), 'online')
  assert.deepEqual(packets, [{ type: 'notification.created' }])
  socket.close()
  last.wire.emit('message', { data: '{"type":"private"}' })
  assert.equal(queued.length, 0)
  assert.equal(packets.length, 1)
})
