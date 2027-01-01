import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { copyResources, readImage, readTrack, referencedResources, removeUnusedResources, storeImage, storeTrack } from '../../src/platform/files/dashboardResources.ts'
import { createDashboardFile } from '../../src/platform/files/workFolder.ts'

const { Blob, File, TextEncoder, crypto } = globalThis

// Carpetas y archivos en memoria con lo mínimo de File System Access.
function folder(name, entries = {}) {
  const map = new Map(Object.entries(entries)), missing = () => { throw Object.assign(new Error('no está'), { name: 'NotFoundError' }) }
  return { kind: 'directory', name, map,
    async getDirectoryHandle(key, { create } = {}) { if (!map.has(key)) { if (!create) missing(); map.set(key, folder(key)) } return map.get(key) },
    async getFileHandle(key, { create } = {}) { if (!map.has(key)) { if (!create) missing(); map.set(key, file(key, '')) } return map.get(key) },
    async *values() { yield* [...map.values()] }, async removeEntry(key) { map.delete(key) } }
}
function file(name, text) {
  let content = new File([text], name, { lastModified: 1 })
  return { kind: 'file', name, async getFile() { return content },
    async createWritable() { let data; return { async write(value) { data = value }, async close() { content = new File([data], name, { lastModified: 2 }) }, async abort() {} } } }
}
const hash = async text => Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))).toString('hex')
const png = text => new File([text], 'x.png', { type: 'image/png' })
const names = (dashboard, key) => [...dashboard.map.get(key)?.map.keys() ?? []].sort()

test('los originales conservan su nombre, sin sobrescribir ni repetir', async () => {
  const d = folder('d'), a = 'sha256:' + await hash('uno'), b = 'sha256:' + await hash('dos')
  assert.equal(await storeImage(d, a, png('uno'), 'Foto meta.png'), true)
  assert.equal(await storeImage(d, a, png('uno'), 'otra.png'), false)
  assert.equal(await storeImage(d, b, png('dos'), 'Foto meta.png'), true)
  assert.deepEqual(names(d, 'imagenes'), ['Foto meta.png', 'Foto meta_2.png'])
  assert.equal(await (await readImage(d, b)).text(), 'dos')
  assert.equal(await (await readImage(d, a)).text(), 'uno')
  await storeTrack(d, await hash('gpx'), new Blob(['gpx']), 'salida/10K?.gpx')
  assert.deepEqual(names(d, 'tracks'), ['salida10K.gpx'])
})
test('un original guardado antes con la huella por nombre se encuentra y no se duplica', async () => {
  const h = await hash('uno'), d = folder('d', { imagenes: folder('imagenes', { [h + '.png']: file(h + '.png', 'uno') }) })
  assert.equal((await readImage(d, 'sha256:' + h)).name, h + '.png')
  assert.equal(await storeImage(d, 'sha256:' + h, png('uno'), 'foto.png'), false)
})
test('Guardar como copia con el nombre del UIBoard; el fondo, con el del archivo', async () => {
  const from = folder('a'), to = folder('b'), a = await hash('uno'), b = await hash('dos'), t = await hash('gpx')
  await storeImage(from, 'sha256:' + a, png('uno'), 'foto.png'); await storeImage(from, 'sha256:' + b, png('dos'), 'plano.png'); await storeTrack(from, t, new Blob(['gpx']), 'ruta.gpx')
  await copyResources(from, to, referencedResources({ board: { backgroundImage: { resourceId: 'sha256:' + b }, images: [{ resourceId: 'sha256:' + a, name: 'foto.png' }] }, map: { gpx: [{ fingerprint: t, name: 'ruta.gpx' }] } }))
  assert.deepEqual(names(to, 'imagenes'), ['foto.png', 'plano.png']); assert.deepEqual(names(to, 'tracks'), ['ruta.gpx'])
  assert.equal(await (await readTrack(to, t)).text(), 'gpx')
})
const board = (...ids) => JSON.stringify({ format: 'angie-uiboard', board: { images: ids.map(id => ({ resourceId: 'sha256:' + id, name: 'foto.png' })) } })
const cleanup = (dashboards, options) => removeUnusedResources(folder('raiz', { dashboards: folder('dashboards', dashboards) }), options)
test('Quitar archivos sin usar respeta los usados y los que no son de la app', async () => {
  const a = await hash('uno'), d = folder('d', { 'd.uiboard.json': file('d.uiboard.json', board(a)) })
  await storeImage(d, 'sha256:' + a, png('uno'), 'foto.png'); await storeImage(d, 'sha256:' + await hash('dos'), png('dos'), 'vieja.png')
  d.map.get('imagenes').map.set('notas.txt', file('notas.txt', 'mío'))
  assert.deepEqual(await cleanup({ d }), { removed: 1, skipped: [] })
  assert.deepEqual(names(d, 'imagenes'), ['foto.png', 'notas.txt'])
})
test('Quitar archivos sin usar no toca un UIBoard abierto, aunque se abra mientras se revisa', async () => {
  const d = folder('d', { 'd.uiboard.json': file('d.uiboard.json', board()) })
  await storeImage(d, 'sha256:' + await hash('uno'), png('uno'), 'foto.png')
  assert.deepEqual(await cleanup({ d }, { inUse: async () => true }), { removed: 0, skipped: ['d'] })
  let asked = 0
  assert.deepEqual(await cleanup({ d }, { inUse: async () => ++asked > 1 }), { removed: 0, skipped: ['d'] })
  assert.deepEqual(names(d, 'imagenes'), ['foto.png'])
})
test('Quitar archivos sin usar respeta lo que usa la copia local sin guardar', async () => {
  const a = await hash('uno'), d = folder('d', { 'd.uiboard.json': file('d.uiboard.json', board()) })
  await storeImage(d, 'sha256:' + a, png('uno'), 'foto.png')
  assert.deepEqual(await cleanup({ d }, { unsaved: [JSON.parse(board(a))] }), { removed: 0, skipped: [] })
})
test('Quitar archivos sin usar no se fía de un UIBoard dañado o ausente', async () => {
  const damaged = folder('damaged', { 'x.uiboard.json': file('x.uiboard.json', '{}') }), empty = folder('empty')
  for (const d of [damaged, empty]) await storeImage(d, 'sha256:' + await hash('uno'), png('uno'), 'foto.png')
  assert.deepEqual(await cleanup({ damaged, empty }), { removed: 0, skipped: ['damaged', 'empty'] })
  assert.deepEqual(names(empty, 'imagenes'), ['foto.png'])
})

// Node 22 no trae Web Locks: turnos por nombre, lo justo para lo que usa la app.
if (!globalThis.navigator.locks) {
  const turns = new Map()
  Object.defineProperty(globalThis.navigator, 'locks', { value: { request(name, _options, run) {
    const turn = (turns.get(name) ?? Promise.resolve()).then(() => run({ name }))
    turns.set(name, turn.catch(() => {})); return turn
  } } })
}
test('dos pestañas a la vez: ni dos UIBoard ni dos originales con el mismo nombre se pisan', async () => {
  const root = folder('raiz')
  const made = await Promise.all([createDashboardFile(root, 'Trail'), createDashboardFile(root, 'Trail')])
  assert.deepEqual(made.map(item => item.name).sort(), ['Trail', 'Trail_2'])
  const dashboard = folder('d')
  await Promise.all(['uno', 'dos'].map(async text => storeTrack(dashboard, await hash(text), new Blob([text]), 'ruta.gpx')))
  assert.deepEqual(names(dashboard, 'tracks'), ['ruta.gpx', 'ruta_2.gpx'])
})
