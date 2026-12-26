import { test } from 'node:test'
import assert from 'node:assert/strict'
import { copyDashboardData, mergeItems, NewerDataError, readDataFile, writeDataFile } from '../../src/platform/files/dashboardData.ts'
import { createDashboardDataSync } from '../../src/features/document/dashboardDataSync.ts'

const { File } = globalThis
// Carpetas y archivos en memoria con lo mínimo de File System Access.
function folder(name) {
  const map = new Map(), missing = () => { throw Object.assign(new Error('no está'), { name: 'NotFoundError' }) }
  return { kind: 'directory', name, map, writes: 0,
    async getFileHandle(key, { create } = {}) {
      if (!map.has(key)) { if (!create) missing(); map.set(key, '') }
      return { kind: 'file', name: key, getFile: async () => new File([map.get(key)], key),
        createWritable: async () => { let data; return { write: async value => { data = value }, close: async () => { this.writes++; map.set(key, data) }, abort: async () => {} } } }
    } }
}
const item = (id, title = id) => ({ id, title })
const parse = value => { if (!Array.isArray(value)) throw new Error('mal'); return value }
const items = (d, name = 'calendario.json') => JSON.parse(d.map.get(name)).items.map(x => x.title).sort()

test('mezcla: lo cambiado en un lado gana y nada se pierde si cambian los dos', () => {
  const base = [item('a'), item('b'), item('c'), item('d')]
  const local = [item('a', 'a pc'), item('b'), item('d', 'd pc'), item('n')]
  const file = [item('a'), item('b', 'b tablet'), item('c', 'c tablet'), item('m')]
  assert.deepEqual(mergeItems(base, local, file), [item('a', 'a pc'), item('b', 'b tablet'), item('d', 'd pc'), item('n'), item('c', 'c tablet'), item('m')])
  assert.deepEqual(mergeItems(base, base, []), [])
  assert.deepEqual(mergeItems([], [item('a', 'pc')], [item('a', 'tablet')]), [item('a', 'pc')])
})

test('archivo: ida y vuelta, vacío, dañado y de una versión nueva', async () => {
  const d = folder('d')
  assert.deepEqual(await readDataFile(d, 'calendario.json', parse), { items: null, damaged: null })
  await writeDataFile(d, 'calendario.json', [item('a')])
  assert.deepEqual((await readDataFile(d, 'calendario.json', parse)).items, [item('a')])
  d.map.set('calendario.json', ''); assert.equal((await readDataFile(d, 'calendario.json', parse)).damaged, null)
  d.map.set('calendario.json', '{"for'); assert.equal((await readDataFile(d, 'calendario.json', parse)).damaged, '{"for')
  d.map.set('calendario.json', '{"format":"calendario.json","version":2,"items":[]}')
  await assert.rejects(readDataFile(d, 'calendario.json', parse), NewerDataError)
  const copy = folder('copia'); await copyDashboardData(d, copy); assert.deepEqual([...copy.map.keys()], ['calendario.json'])
})

/** Un equipo: su «navegador» guarda por ámbito; `legacy`, la lista común de antes. */
function device(legacy = []) {
  const store = new Map(), bases = new Map(), log = []
  let scope = null, adopted = false, snapshot = { active: false, documentGeneration: 0, fileBusy: false, replacing: false, fileName: null, fileSavedAt: null, document: { document: { title: '' } } }, target = null
  const calendar = { subscribe: () => () => {},
    async switchScope(next, carry) { const old = store.get(scope) ?? []; scope = next; if (!next) return 0
      if (carry) store.set(next, [...store.get(next) ?? [], ...old]); if (adopted) return 0
      adopted = true; store.set(next, [...store.get(next) ?? [], ...legacy]); return legacy.length },
    async merge(run) { const next = run(store.get(scope) ?? [], bases.get(scope) ?? []); store.set(scope, next); return next },
    async saveBase(key, value) { bases.set(key, value) }, parse }
  const timers = { ...calendar, switchScope: async () => 0, merge: async run => run([], []), saveBase: async () => {} }
  let running = 0
  const sync = createDashboardDataSync({ document: { getSnapshot: () => snapshot, subscribe: () => () => {}, dataTarget: async () => target }, calendar, timers,
    runningAlarms: () => running, onAdopted: (e, t) => log.push(['adoptado', e, t]), onClosedRunning: (title, n) => log.push(['cerrado', title, n]),
    onError: name => log.push(['error', name]), onDamaged: name => log.push(['dañado', name]) })
  let generation = 0
  return { log, get list() { return (store.get(scope) ?? []).map(x => x.title).sort() }, set: next => store.set(scope, next), get: () => store.get(scope) ?? [], run: n => { running = n },
    async open(title, where, dir, same = false) { if (!same) generation++; target = title && { scope: where, folder: dir }; snapshot = { ...snapshot, active: Boolean(title), documentGeneration: generation, document: { document: { title: title ?? '' } } }; await sync.sync() },
    sync: () => sync.sync() }
}

test('cada dashboard tiene lo suyo y lo común entra solo en el primero', async () => {
  const pc = device([item('viejo')]), a = folder('a'), b = folder('b')
  await pc.open('A', 'f:1/a/x', a); assert.deepEqual(items(a), ['viejo']); assert.deepEqual(pc.log, [['adoptado', 1, 0]])
  await pc.open('B', 'f:1/b/y', b); assert.deepEqual(pc.list, []); assert.equal(b.map.has('calendario.json'), false)
  pc.set([item('nuevo')]); await pc.sync(); assert.deepEqual(items(b), ['nuevo'])
  await pc.open('A', 'f:1/a/x', a); assert.deepEqual(pc.list, ['viejo'])
})

test('Guardar como lleva la agenda al nuevo y no la quita del anterior', async () => {
  const pc = device(), a = folder('a'), b = folder('b')
  await pc.open('A', 'f:1/a/x', a); pc.set([item('uno')]); await pc.sync()
  await pc.open('A', 'f:1/b/x', b, true); assert.deepEqual(items(b), ['uno'])
  pc.set([item('uno'), item('dos')]); await pc.sync()
  await pc.open('A', 'f:1/a/x', a); assert.deepEqual(pc.list, ['uno']); assert.deepEqual(items(b), ['dos', 'uno'])
})

test('dos equipos sin conexión se juntan, y los borrados se respetan', async () => {
  const pc = device(), tablet = device(), d = folder('d')
  await pc.open('A', 'f:1/d/x', d); pc.set([item('a'), item('b')]); await pc.sync()
  await tablet.open('A', 'f:1/d/x', d); assert.deepEqual(tablet.list, ['a', 'b'])
  await tablet.open('A', 'f:1/d/x', null, true)
  tablet.set([item('b'), item('t')]); await tablet.sync(); pc.set([...pc.get(), item('p')]); await pc.sync()
  await tablet.open('A', 'f:1/d/x', d, true); assert.deepEqual(items(d), ['b', 'p', 't'])
  await pc.sync(); assert.deepEqual(pc.list, ['b', 'p', 't'])
  const writes = d.writes; await pc.sync(); await tablet.sync(); await pc.sync(); assert.equal(d.writes, writes)
})

test('archivo dañado se aparta; fallo de escritura avisa una vez; cerrar avisa de lo que sigue en marcha', async () => {
  const pc = device(), d = folder('d')
  await pc.open('A', 'f:1/d/x', d); pc.set([item('a')]); await pc.sync()
  d.map.set('calendario.json', '{roto'); await pc.sync()
  assert.deepEqual(items(d), ['a']); assert.equal([...d.map.entries()].find(([k]) => k.includes('_dañado_'))[1], '{roto')
  const good = d.getFileHandle; d.getFileHandle = async () => { throw new Error('disco') }
  await pc.sync(); await pc.sync(); d.getFileHandle = good
  assert.deepEqual(pc.log.filter(x => x[0] === 'error'), [['error', 'calendario.json'], ['error', 'temporizadores.json']])
  pc.run(2); await pc.open(null); assert.deepEqual(pc.log.at(-1), ['cerrado', 'A', 2]); assert.deepEqual(pc.list, [])
})
