import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { createDocumentOriginals } from '../../src/features/document/documentOriginals.ts'
import { registerImage, releaseImages } from '../../src/storage/imageResources.ts'

const { File, setImmediate } = globalThis
const missing = () => { throw Object.assign(new Error('no está'), { name: 'NotFoundError' }) }
// Carpetas en memoria; `disk.fails` simula que el disco rechaza la escritura.
const disk = { fails: false }
function file(name, content = new File([], name)) {
  return { kind: 'file', name, async getFile() { return content },
    async createWritable() { if (disk.fails) throw new Error('disco'); let data; return { async write(value) { data = value }, async close() { content = new File([data], name) }, async abort() {} } } }
}
function folder(name) {
  const map = new Map()
  return { kind: 'directory', name, map,
    async getDirectoryHandle(key, { create } = {}) { if (!map.has(key)) { if (!create) missing(); map.set(key, folder(key)) } return map.get(key) },
    async getFileHandle(key, { create } = {}) { if (!map.has(key)) { if (!create) missing(); map.set(key, file(key)) } return map.get(key) },
    async *values() { yield* [...map.values()] }, async removeEntry(key) { map.delete(key) },
    async resolve(target) { for (const [key, item] of map) { if (item === target) return [key]; const rest = await item.resolve?.(target); if (rest) return [key, ...rest] } return null } }
}
function memoryPending() {
  const rows = new Map(), key = (...parts) => parts.join('|')
  return { rows,
    async put(doc, dashboard, id, blob) { rows.set(key(doc, dashboard, id), blob) },
    async get(doc, id) { for (const [name, blob] of rows) if (name.startsWith(doc + '|') && name.endsWith('|' + id)) return blob; return null },
    async keys(doc, dashboard) { return [...rows.keys()].filter(name => name.startsWith(key(doc, dashboard, ''))).map(name => name.split('|')[2]) },
    async remove(doc, dashboard, ids) { for (const id of ids) rows.delete(key(doc, dashboard, id)) } }
}
async function setup({ status = 'ready', loose = false } = {}) {
  disk.fails = false; releaseImages()
  const root = folder('raiz'), dashboard = await (await root.getDirectoryHandle('dashboards', { create: true })).getDirectoryHandle('d', { create: true })
  const own = loose ? file('suelto.uiboard.json') : await dashboard.getFileHandle('d.uiboard.json', { create: true })
  const pending = memoryPending(), failures = [], world = { status, file: own, data: null, root, dashboard }
  const workFolder = { getSnapshot: () => ({ status: world.status, folder: world.status === 'none' ? null : { handle: root } }), readyFolder: () => world.status === 'ready' ? root : null, async refresh() {} }
  const make = () => createDocumentOriginals({ workFolder, pending, session: () => ({ data: world.data, file: world.file }), onFailure: () => failures.push(1) })
  return Object.assign(world, { pending, failures, make, originals: make() })
}
async function image(text) { return registerImage(new File([Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.from(text)])], 'x.png', { type: 'image/png' })) }
const board = (...ids) => ({ document: { id: 'doc' }, board: { images: ids.map(id => ({ resourceId: id, name: 'foto.png' })) } })
const stored = world => [...world.dashboard.map.get('imagenes')?.map.keys() ?? []]

test('sin permiso, la imagen queda en el navegador y se recupera tras recargar', async () => {
  const world = await setup({ status: 'permission' }), id = await image('uno')
  world.data = board(id); await world.originals.sync()
  assert.equal(world.pending.rows.size, 1); assert.equal(world.originals.unsafe(), false); assert.equal(world.originals.uncopied(), true)
  releaseImages()
  const reloaded = world.make()
  assert.ok(await reloaded.image(id))
})
test('al volver el permiso se copia a la carpeta y se quita del navegador', async () => {
  const world = await setup({ status: 'permission' }), id = await image('uno')
  world.data = board(id); await world.originals.sync(); releaseImages()
  world.status = 'ready'
  const reloaded = world.make(); await reloaded.sync()
  assert.deepEqual(stored(world), ['foto.png']); assert.equal(world.pending.rows.size, 0); assert.equal(reloaded.uncopied(), false)
})
test('si el disco falla, se avisa y la imagen queda en el navegador', async () => {
  const world = await setup(), id = await image('uno')
  world.data = board(id); disk.fails = true; await world.originals.sync()
  assert.equal(world.failures.length, 1); assert.equal(world.pending.rows.size, 1); assert.equal(world.originals.uncopied(), true)
})
test('una imagen leída de la carpeta no cuenta como pendiente al perder el permiso', async () => {
  const world = await setup(), id = await image('uno')
  world.data = board(id); await world.originals.sync(); releaseImages()
  const reloaded = world.make(); await registerImage(await reloaded.image(id))
  world.status = 'permission'; await reloaded.sync()
  assert.equal(world.pending.rows.size, 0); assert.equal(reloaded.uncopied(), false)
})
test('un archivo suelto no deja nada en el navegador ni avisa', async () => {
  const world = await setup({ loose: true }), id = await image('uno')
  world.data = board(id); await world.originals.sync()
  assert.equal(world.pending.rows.size, 0); assert.equal(world.originals.uncopied(), false)
})
test('al descartar se quita lo no guardado y se conserva lo que usa el archivo', async () => {
  const world = await setup({ status: 'permission' }), a = await image('uno'), b = await image('dos')
  world.originals.opened(board())
  world.data = board(a); await world.originals.sync(); world.originals.saved(world.data)
  world.data = board(a, b); await world.originals.sync()
  await world.originals.discard()
  assert.deepEqual([...world.pending.rows.keys()], ['doc|d|i:' + a])
})
test('Guardar como no quita del navegador lo que le falta al UIBoard original', async () => {
  const world = await setup({ status: 'permission' }), id = await image('uno')
  world.data = board(id); await world.originals.sync()
  const copy = await (await world.root.getDirectoryHandle('dashboards')).getDirectoryHandle('copia', { create: true })
  world.file = await copy.getFileHandle('copia.uiboard.json', { create: true }); world.status = 'ready'
  await world.originals.sync()
  assert.ok(copy.map.get('imagenes').map.has('foto.png')); assert.equal(world.pending.rows.size, 1)
})
test('cerrar a mitad de copia no mezcla ni pierde los originales', async () => {
  const world = await setup(), a = await image('uno'), b = await image('dos')
  world.data = board(a, b)
  const copying = world.originals.sync()
  while (!world.dashboard.map.has('imagenes')) await new Promise(resolve => setImmediate(resolve))
  releaseImages(); world.data = null; world.originals.opened(null)
  await copying
  assert.deepEqual(stored(world), ['foto.png', 'foto_2.png'])
})
