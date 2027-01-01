import { test } from 'node:test'
import assert from 'node:assert/strict'
import { confirmedOthers, createDashboardSessions } from '../../src/features/document/dashboardLock.ts'

const { File } = globalThis
const missing = () => { throw Object.assign(new Error('no está'), { name: 'NotFoundError' }) }
function file(name) {
  let content = new File([], name)
  return { kind: 'file', name, async getFile() { return content },
    async createWritable() { let data; return { async write(value) { data = value }, async close() { content = new File([data], name) }, async abort() {} } } }
}
function folder(name) {
  const map = new Map(), self = { kind: 'directory', name, map,
    async getDirectoryHandle(key, { create } = {}) { if (!map.has(key)) { if (!create) missing(); map.set(key, folder(key)) } return map.get(key) },
    async getFileHandle(key, { create } = {}) { if (!map.has(key)) { if (!create) missing(); map.set(key, file(key)) } return map.get(key) },
    async *values() { yield* [...map.values()] }, async removeEntry(key) { if (!map.delete(key)) missing() }, async isSameEntry(other) { return other === self },
    async resolve(target) { for (const [key, item] of map) { if (item === target) return [key]; const rest = await item.resolve?.(target); if (rest) return [key, ...rest] } return null } }
  return self
}
/** Dos sesiones sobre el mismo dashboard: `a` lo abre y `b` mira; `alive` son las pestañas vivas de cada navegador. */
async function setup(t, { browserB = 'pc', alive = ['a', 'b'] } = {}) {
  const root = folder('raiz'), dashboard = await (await root.getDirectoryHandle('dashboards', { create: true })).getDirectoryHandle('d', { create: true })
  const board = await dashboard.getFileHandle('d.uiboard.json', { create: true }), clock = { now: new Date('2027-01-01T10:00:00.000Z') }
  const make = (session, browser) => createDashboardSessions({ root: async () => root, session, browser, origin: 'x', now: () => clock.now, aliveSessions: async () => alive && new Set(alive) })
  const a = make('a', 'pc'), b = make('b', browserB)
  t.after(() => Promise.all([a.close(), b.close()]))
  await a.open(board)
  const record = async () => JSON.parse(await (await dashboard.map.get('sesiones').map.get('a.json').getFile()).text())
  return { a, b, board, clock, record }
}
test('otra pestaña viva del mismo navegador cuenta como sesión abierta', async t => {
  const { b, board } = await setup(t)
  assert.equal(confirmedOthers(await b.inspect(board)).length, 1)
})
test('una pestaña que ya no existe no cuenta, y su registro queda cerrado', async t => {
  const { b, board, record } = await setup(t, { alive: ['b'] })
  assert.deepEqual(await b.inspect(board), [])
  assert.ok((await record()).closedAt)
})
test('de otro navegador o equipo solo se sabe por su señal', async t => {
  const { b, board, clock, record } = await setup(t, { browserB: 'tablet', alive: ['b'] })
  assert.equal(confirmedOthers(await b.inspect(board)).length, 1)
  clock.now = new Date('2027-01-01T10:06:00.000Z')
  assert.equal(confirmedOthers(await b.inspect(board)).length, 0)
  assert.equal((await record()).closedAt, null)
})
test('si el navegador no puede decir qué pestañas viven, vale la señal', async t => {
  const { b, board } = await setup(t, { alive: null })
  assert.equal(confirmedOthers(await b.inspect(board)).length, 1)
})
test('al recargar, la pestaña sigue constando como quien guardó el archivo', async t => {
  const { a, b, board } = await setup(t)
  await a.saved('a'.repeat(64)); await a.close(); await a.open(board)
  assert.equal((await b.whoSaved(board, 'a'.repeat(64)))?.session, 'a')
})
