import { describe, test } from 'node:test'
import { Blob } from 'node:buffer'
import assert from 'node:assert/strict'
import { drawingHistory, recordDrawingEdit, replayDrawingEdit } from '../../src/features/drawing/drawingHistory.ts'
import { commandResult } from '../../src/domain/document/documentCommand.ts'
import { gpxResource, releaseRemovedGpx, retainGpx } from '../../src/storage/gpxResources.ts'

// Almacén mínimo: lo justo que usa el historial (documento, generación y aplicar un comando).
function fakeStore(document) {
  const state = { document, documentGeneration: 1 }
  return {
    getSnapshot: () => state,
    applyDocumentCommand(command) { const result = command(state.document); if (result.changed) state.document = result.document; return true },
  }
}
const reference = (id, color = '#FF0000') => ({ id, name: id + '.gpx', size: 1, lastModified: 0, fingerprint: id, visible: true, color, kilometers: false, kilometerInterval: 1 })
const setMap = map => document => commandResult(document, { ...document, map })
const base = () => ({ elements: [], board: { quickNotes: [] }, plan: { pins: [], strokes: [] }, map: { markers: [], gpx: [] } })

describe('deshacer en el Mapa (24-12)', () => {
  test('añadir un GPX, deshacer y rehacer', () => {
    const store = fakeStore(base())
    recordDrawingEdit(store, 'map', setMap({ markers: [], gpx: [reference('a')] }))
    assert.equal(store.getSnapshot().document.map.gpx.length, 1)
    assert.ok(replayDrawingEdit(store, 'map', 'undo'))
    assert.equal(store.getSnapshot().document.map.gpx.length, 0)
    assert.ok(replayDrawingEdit(store, 'map', 'redo'))
    assert.deepEqual(store.getSnapshot().document.map.gpx.map(item => item.id), ['a'])
  })
  test('cambios de color y marcadores, uno a uno', () => {
    const store = fakeStore(base())
    recordDrawingEdit(store, 'map', setMap({ markers: [], gpx: [reference('a')] }))
    recordDrawingEdit(store, 'map', setMap({ markers: [], gpx: [reference('a', '#00FF00')] }))
    recordDrawingEdit(store, 'map', setMap({ markers: [{ id: 'm', name: 'Meta', latitude: 1, longitude: 1 }], gpx: [reference('a', '#00FF00')] }))
    replayDrawingEdit(store, 'map', 'undo')
    assert.equal(store.getSnapshot().document.map.markers.length, 0)
    replayDrawingEdit(store, 'map', 'undo')
    assert.equal(store.getSnapshot().document.map.gpx[0].color, '#FF0000')
    assert.equal(drawingHistory(store, 'map').redo.length, 2)
  })
  test('en el Plano, lo del mapa va a su historial y su Deshacer lo devuelve', () => {
    const store = fakeStore(base())
    recordDrawingEdit(store, 'plan', setMap({ markers: [], gpx: [reference('a')] }))
    assert.equal(drawingHistory(store, 'map').undo.length, 0)
    assert.ok(replayDrawingEdit(store, 'plan', 'undo'))
    assert.equal(store.getSnapshot().document.map.gpx.length, 0)
  })
  test('si otra herramienta cambió lo mismo después, no deshace a ciegas', () => {
    const store = fakeStore(base())
    recordDrawingEdit(store, 'map', setMap({ markers: [], gpx: [reference('a')] }))
    store.applyDocumentCommand(setMap({ markers: [], gpx: [reference('b')] }))
    assert.throws(() => replayDrawingEdit(store, 'map', 'undo'), /otra herramienta/)
  })
  test('el original de un GPX retirado sigue en memoria mientras se pueda deshacer', async () => {
    const store = fakeStore(base())
    retainGpx({ fingerprint: 'a', blob: new Blob(['<gpx/>']) }); retainGpx({ fingerprint: 'z', blob: new Blob(['<gpx/>']) })
    recordDrawingEdit(store, 'map', setMap({ markers: [], gpx: [reference('a')] }))
    recordDrawingEdit(store, 'map', setMap({ markers: [], gpx: [] }))
    releaseRemovedGpx(['a', 'z'], () => new Set())
    await Promise.resolve()
    assert.ok(gpxResource('a'), 'a: Deshacer puede devolverlo')
    assert.equal(gpxResource('z'), undefined, 'z: ningún deshacer lo necesita')
  })
})
