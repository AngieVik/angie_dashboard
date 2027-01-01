import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createTimerStore } from '../../src/features/clock/timerStore.ts'
import { mergeTimers } from '../../src/features/clock/timerMerge.ts'
import { AlarmController } from '../../src/features/clock/alarmController.ts'

const { performance, setTimeout, structuredClone } = globalThis
globalThis.window = { setInterval: () => 0, clearInterval() {}, addEventListener() {}, removeEventListener() {} }
globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {} }
globalThis.BroadcastChannel = undefined

/** Navegador compartido por varias pestañas; `fail` simula que no deja guardar. Cada dashboard tiene su lista. */
function browser() {
  const lists = new Map(), disk = { fail: false, gate: null, lists, get timers() { return lists.get('x') ?? null } }
  const tab = () => {
    const ringing = new Set()
    let open = 'x'
    const store = createTimerStore({
      async exchange(base, mine, scope = open) {
        await disk.gate
        if (disk.fail) throw new Error('sin sitio')
        if (scope === null) return { timers: mine, changed: false, damaged: false }
        const saved = lists.get(scope), before = JSON.stringify(saved)
        lists.set(scope, structuredClone(saved ? mergeTimers(base, mine, saved) : mine))
        return { timers: structuredClone(lists.get(scope)), changed: before !== JSON.stringify(lists.get(scope)), damaged: false }
      },
      openScope: async scope => { open = scope; return 0 }, mergeTimers: async run => ({ items: run(lists.get(open), []), changed: false }), saveBase: async () => {},
    }, { startAlarm: async id => { ringing.add(id) }, acknowledge: id => { ringing.delete(id) }, stop: () => ringing.clear(), keepSounding() {} }, 60)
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

test('sin poder guardar, cambiar de UIBoard no pierde los temporizadores del anterior', async () => {
  const { disk, tab } = browser(), a = tab()
  await a.store.switchScope('x', false)
  disk.fail = true
  a.store.add('tminus'); const { id } = a.timers()[0]; a.store.setDuration(id, 600); a.store.start(id); await a.flush()
  await a.store.switchScope('y', false)
  assert.equal(a.timers().length, 0)
  assert.equal(await a.store.secure(), false)
  await a.store.switchScope('x', false)
  assert.deepEqual(a.timers().map(timer => [timer.id, timer.status]), [[id, 'running']])
  // Y si vuelve a poder guardarse con otro abierto, van al suyo y no a este.
  await a.store.switchScope('y', false)
  disk.fail = false; await a.refresh()
  assert.deepEqual([disk.lists.get('x')?.length, disk.lists.get('y')?.length ?? 0], [1, 0])
  assert.equal(await a.store.secure(), true)
})
test('un guardado colgado no retiene el cambio de UIBoard ni Actualizar', async () => {
  const { disk, tab } = browser(), a = tab()
  await a.store.switchScope('x', false)
  let free; disk.gate = new Promise(resolve => { free = resolve })
  a.store.add('tzero')
  assert.equal(await a.store.secure(), false)
  await a.store.switchScope('y', false)
  assert.equal(a.timers().length, 0)
  disk.gate = null; free(); await a.refresh()
  assert.equal(disk.lists.get('x').length, 1)
})

/** Audio que falla según `outcome`. */
function speaker(outcome) {
  const audio = { loop: false, currentTime: 0, paused: true, calls: 0, loads: 0, pause() { this.paused = true }, load() { this.loads++ },
    async play() { this.calls++; const error = outcome(this.calls); if (error === 'hang') return new Promise(() => {}); if (error) throw Object.assign(new Error(error), { name: error }); this.paused = false } }
  return { audio, alarm: new AlarmController(audio) }
}
test('la alarma insiste hasta sonar y calla al atenderla', async () => {
  for (const problem of ['AbortError', 'NotAllowedError']) {
    const { audio, alarm } = speaker(call => call < 3 && problem), now = performance.now()
    await alarm.startAlarm('a')
    alarm.keepSounding(now + 100); assert.equal(audio.calls, 1)
    alarm.keepSounding(now + 3000); await wait(0); assert.notEqual(alarm.getSnapshot().error, null)
    alarm.keepSounding(now + 6000); await wait(0)
    assert.equal(alarm.getSnapshot().error, null); assert.equal(audio.paused, false)
    alarm.keepSounding(now + 9000); assert.equal(audio.calls, 3)
    alarm.acknowledge('a'); alarm.keepSounding(now + 12000); assert.deepEqual([audio.calls, audio.paused], [3, true])
  }
})
test('la alarma vuelve si algo la corta o si el audio se queda cargando', async () => {
  const { audio, alarm } = speaker(call => call === 2 && 'hang'), now = performance.now()
  await alarm.startAlarm('a'); audio.paused = true
  alarm.keepSounding(now + 3000); assert.equal(audio.calls, 2)
  alarm.keepSounding(now + 6000); assert.equal(audio.calls, 2)
  alarm.keepSounding(now + 20000); await wait(0)
  assert.deepEqual([audio.calls, audio.paused], [3, false])
})
