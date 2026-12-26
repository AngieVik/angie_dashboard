import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createTimerStore } from '../../src/features/clock/timerStore.ts'
import { mergeTimers } from '../../src/features/clock/timerMerge.ts'

const { setTimeout, structuredClone } = globalThis
globalThis.window = { setInterval: () => 0, clearInterval() {}, addEventListener() {}, removeEventListener() {} }
globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {} }
globalThis.BroadcastChannel = undefined

/** Navegador compartido por varias pestañas; `fail` simula que no deja guardar. */
function browser() {
  const disk = { timers: null, fail: false, gate: null }
  const tab = () => {
    const ringing = new Set()
    const store = createTimerStore({
      async exchange(base, mine) {
        await disk.gate
        if (disk.fail) throw new Error('sin sitio')
        const before = JSON.stringify(disk.timers)
        disk.timers = structuredClone(disk.timers ? mergeTimers(base, mine, disk.timers) : mine)
        return { timers: structuredClone(disk.timers), changed: before !== JSON.stringify(disk.timers), damaged: false }
      },
      openScope: async () => 0, mergeTimers: async run => ({ items: run(disk.timers, []), changed: false }), saveBase: async () => {},
    }, { startAlarm: async id => { ringing.add(id) }, acknowledge: id => { ringing.delete(id) }, stop: () => ringing.clear() })
    store.connect()
    const flush = async () => { for (let i = 0; i < 4; i++) await store.flush() }
    return { store, ringing, flush, refresh: async () => { store.setNote('nadie', ''); await flush() }, timers: () => store.getSnapshot().timers }
  }
  return { disk, tab }
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
/** Cuenta atrás de 1 s ya en marcha. */
async function countdown(tab, kind = 'tminus') {
  tab.store.add(kind)
  const { id } = tab.timers().at(-1)
  tab.store.setDuration(id, 1); tab.store.start(id); await tab.flush()
  return id
}

test('suena aunque no se pueda guardar, y se guarda al recuperarse', async () => {
  const { disk, tab } = browser(), a = tab()
  await a.store.switchScope('x', false)
  disk.fail = true
  const id = await countdown(a)
  assert.equal(a.store.getSnapshot().storageUnavailable, true)
  assert.equal(a.timers()[0].status, 'running')
  await wait(1020); a.store.tick()
  assert.ok(a.ringing.has(id))
  a.store.acknowledge(id); assert.equal(a.ringing.size, 0)
  disk.fail = false; await a.refresh()
  assert.equal(a.store.getSnapshot().storageUnavailable, false)
  assert.equal(disk.timers[0].status, 'completed')
})

test('responde y suena con el guardado colgado', async () => {
  const { disk, tab } = browser(), a = tab()
  let open; disk.gate = new Promise(resolve => { open = resolve })
  a.store.add('advisory'); const { id } = a.timers()[0]
  a.store.setDuration(id, 1); a.store.start(id)
  await wait(1020); a.store.tick()
  assert.ok(a.ringing.has(id))
  open(); await a.flush()
  assert.deepEqual(disk.timers.map(t => [t.id, t.status, t.alertActive]), [[id, 'completed', true]])
})

test('dos pestañas: nada se pisa, suena en las dos y se calla desde cualquiera', async () => {
  const { disk, tab } = browser(), a = tab(), b = tab()
  await a.store.switchScope('x', false); await b.store.switchScope('x', false)
  const one = await countdown(a), two = await countdown(b)
  a.store.add('tzero'); await a.flush(); await b.refresh()
  assert.equal(disk.timers.length, 3); assert.equal(b.timers().length, 3)
  await wait(1020); a.store.tick(); b.store.tick()
  assert.deepEqual([a.ringing.size, b.ringing.size], [2, 2])
  await a.flush(); await b.flush()
  a.store.acknowledge(one); b.store.acknowledge(two)
  await a.flush(); await b.flush(); await a.refresh()
  assert.deepEqual([a.ringing.size, b.ringing.size], [0, 0])
})

test('una pestaña que despierta tarde no vuelve a encender ni a crear lo ya atendido', async () => {
  const { disk, tab } = browser(), a = tab(), b = tab()
  await a.store.switchScope('x', false); await b.store.switchScope('x', false)
  const seen = await countdown(a), closed = await countdown(a); await b.refresh()
  await wait(1020); a.store.tick()
  a.store.acknowledge(seen); a.store.close(closed); await a.flush()
  b.store.tick(); await b.flush(); await a.refresh()
  assert.deepEqual([a.ringing.size, b.ringing.size], [0, 0])
  assert.deepEqual(disk.timers.map(t => [t.id, t.alertActive]), [[seen, false]])
  assert.equal(b.timers().length, 1)
})

test('en reposo no se reescribe: el inicio guardado es estable', async () => {
  const { disk, tab } = browser(), a = tab(), b = tab()
  await a.store.switchScope('x', false); await b.store.switchScope('x', false)
  a.store.add('tzero'); a.store.start(a.timers()[0].id); await a.flush(); await b.refresh()
  const saved = JSON.stringify(disk.timers)
  await wait(30); await a.refresh(); await b.refresh()
  assert.equal(JSON.stringify(disk.timers), saved)
  b.store.pause(b.timers()[0].id); await b.flush(); await a.refresh()
  assert.equal(a.timers()[0].status, 'paused')
})
