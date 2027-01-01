import { test } from 'node:test'
import { Buffer } from 'node:buffer'
import assert from 'node:assert/strict'
import { recordDrawingEdit, replayDrawingEdit } from '../../src/features/drawing/drawingHistory.ts'
import { commandResult } from '../../src/domain/document/documentCommand.ts'
import { gpxResource, releaseRemovedGpx, retainGpx, setGpxCopied } from '../../src/storage/gpxResources.ts'
import { imageBlob, registerImage, releaseRemovedImages } from '../../src/storage/imageResources.ts'
import { GpxGeometryCache } from '../../src/features/map/gpxGeometryCache.ts'
import { readImage } from '../../src/platform/files/dashboardResources.ts'

const { Blob, File, TextEncoder, crypto, setImmediate } = globalThis
const settled = () => new Promise(resolve => setImmediate(resolve))
// Almacén mínimo: lo que usa el historial y, como el de verdad, suelta lo que sale del documento.
function fakeStore() {
  const state = { documentGeneration: 1, document: { elements: [], board: { quickNotes: [], images: [] }, plan: { pins: [], strokes: [] }, map: { markers: [], gpx: [] } } }
  const tracks = () => state.document.map.gpx.map(item => item.fingerprint), images = () => state.document.board.images.map(item => item.source.resourceId)
  return { getSnapshot: () => state,
    applyDocumentCommand(command) {
      const result = command(state.document), oldTracks = tracks(), oldImages = images()
      if (result.changed) state.document = result.document
      releaseRemovedGpx(oldTracks.filter(id => !tracks().includes(id)), () => new Set(tracks()))
      releaseRemovedImages(oldImages.filter(id => !images().includes(id)), () => new Set(images()))
      return true
    } }
}
const track = fingerprint => ({ id: 't', name: 't.gpx', size: 1, lastModified: 0, fingerprint, visible: true, color: '#FF0000', kilometers: false, kilometerInterval: 1 })
const setTrack = fingerprint => document => commandResult(document, { ...document, map: { ...document.map, gpx: fingerprint ? [track(fingerprint)] : [] } })
async function saveVersions(store, name, count, size = 10) {
  for (let n = 1; n <= count; n++) {
    retainGpx({ fingerprint: name + n, blob: new Blob([new Uint8Array(size)]) })
    recordDrawingEdit(store, 'map', setTrack(name + n)); await settled()
  }
}

test('guardar 30 versiones de un track y deshacerlas todas', async () => {
  const store = fakeStore()
  await saveVersions(store, 'v', 30)
  for (let n = 29; n >= 1; n--) { replayDrawingEdit(store, 'map', 'undo'); await settled(); assert.ok(gpxResource('v' + n), 'v' + n) }
})
test('con mucho historial se sueltan primero las versiones ya copiadas en la carpeta; las demás, nunca', async () => {
  const store = fakeStore(), size = 8 * 1024 * 1024
  setGpxCopied(fingerprint => fingerprint !== 'w1')
  await saveVersions(store, 'w', 12, size)
  assert.ok(gpxResource('w1')); assert.equal(gpxResource('w2'), undefined)
  assert.ok(gpxResource('w11')); assert.ok(gpxResource('w12'))
  setGpxCopied(() => false)
})
test('los tracks a la vista siguen teniendo su límite', () => {
  assert.throws(() => { for (let n = 0; n < 30; n++) retainGpx({ fingerprint: 'x' + n, blob: new Blob(['x']) }) }, /límite/)
  releaseRemovedGpx(Array.from({ length: 30 }, (_, n) => 'x' + n), () => new Set())
})
test('guardar la edición de un track grande no cuenta a la vez la versión que sustituye', async () => {
  const cache = new GpxGeometryCache(), consumer = {}, data = pointCount => ({ lines: [], waypoints: [], pointCount })
  cache.setNeeds(consumer, [{ fingerprint: 'old' }]); cache.publish(consumer, [{ fingerprint: 'old', data: data(100_000) }])
  const edited = [{ fingerprint: 'new', data: data(99_000) }]
  await cache.withAdmission(async allowance => { assert.equal(allowance.points, 50_000); assert.throws(() => cache.check(edited)) })
  await cache.withAdmission(async allowance => {
    assert.equal(allowance.points, 150_000); cache.check(edited)
    cache.setNeeds(consumer, [{ fingerprint: 'old' }, { fingerprint: 'new' }]); cache.publish(consumer, edited)
  }, 'old')
  cache.setNeeds(consumer, [{ fingerprint: 'new' }])
  assert.equal(cache.memory().points, 99_000)
})

const png = text => new File([Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.from(text)])], 'x.png', { type: 'image/png' })
const setImages = ids => document => commandResult(document, { ...document, board: { ...document.board, images: ids.map(resourceId => ({ id: resourceId, source: { name: 'x', resourceId } })) } })
test('una imagen quitada sigue en memoria mientras se pueda deshacer, y después se suelta', async () => {
  const store = fakeStore(), first = await registerImage(png('uno')), second = await registerImage(png('dos'))
  recordDrawingEdit(store, 'board', setImages([first])); recordDrawingEdit(store, 'board', setImages([])); await settled()
  assert.ok(imageBlob(first))
  for (let n = 0; n < 101; n++) recordDrawingEdit(store, 'board', setImages(n % 2 ? [] : [second]))
  await settled()
  assert.equal(imageBlob(first), undefined); assert.ok(imageBlob(second))
})
test('un original demasiado grande en la carpeta no se lee', async () => {
  const entries = new Map(), reads = []
  const images = { kind: 'directory', name: 'imagenes', async *values() { yield* entries.values() },
    async getFileHandle(name) { if (!entries.has(name)) throw Object.assign(new Error(), { name: 'NotFoundError' }); return entries.get(name) } }
  const dashboard = { kind: 'directory', name: 'd', async getDirectoryHandle(name) { if (name !== 'imagenes') throw Object.assign(new Error(), { name: 'NotFoundError' }); return images } }
  entries.set('enorme.png', { kind: 'file', name: 'enorme.png', async getFile() { return { size: 51 * 1024 * 1024, lastModified: 1, slice: () => ({ async arrayBuffer() { reads.push(1); return new ArrayBuffer(0) } }) } } })
  const hash = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('a'))).toString('hex')
  assert.equal(await readImage(dashboard, 'sha256:' + hash), null)
  assert.equal(reads.length, 0)
})
