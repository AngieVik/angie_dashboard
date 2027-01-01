/* global performance */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { trackPointNear, worldPoint } from '../../src/features/map/trackHover.ts'

const point = (latitude, longitude) => ({ latitude, longitude })
const track = (lines, waypoints = [], more = {}) => ({ data: { lines, waypoints, pointCount: 0, ...more }, shift: 0 })
/** Pixels at zoom 12, as the map would measure them. */
const pixels = (value, zoom = 12) => value / 2 ** zoom

test('señala el punto de la línea más cercano, también entre dos puntos del track', () => {
  const near = trackPointNear([track([[point(40, -3), point(40, -2)]])], worldPoint(40.001, -2.5), pixels(14))
  const expected = worldPoint(40, -2.5)
  assert.ok(Math.abs(near.x - expected.x) < 1e-9); assert.ok(Math.abs(near.y - expected.y) < 1e-9)
  assert.equal(near.file, 0)
})
test('fuera del alcance no señala nada', () => {
  assert.equal(trackPointNear([track([[point(40, -3), point(40, -2)]])], worldPoint(40.1, -2.5), pixels(14)), null)
})
test('no une los segmentos separados', () => {
  assert.equal(trackPointNear([track([[point(40, -3), point(40, -2.9)], [point(40, -2.1), point(40, -2)]])], worldPoint(40, -2.5), pixels(14)), null)
})
test('entre varios tracks manda el más cercano, y los waypoints también cuentan', () => {
  const files = [track([[point(40.002, -3), point(40.002, -2)]]), track([], [point(40, -2.5)])]
  assert.equal(trackPointNear(files, worldPoint(40.0002, -2.5), pixels(14)).file, 1)
  assert.equal(trackPointNear(files, worldPoint(40.0018, -2.4), pixels(14)).file, 0)
})
test('sigue el track al cruzar el antimeridiano y en la copia del mundo que se ve', () => {
  const crossing = track([[point(0, 179.9), point(0, -179.9)]])
  assert.ok(trackPointNear([crossing], worldPoint(0, 180.05), pixels(14)))
  assert.equal(trackPointNear([crossing], worldPoint(0, 0), pixels(14)), null)
  assert.ok(trackPointNear([{ ...crossing, shift: -360 }], worldPoint(0, -179.95), pixels(14)))
})
test('150.000 puntos no frenan el puntero', () => {
  const big = track([Array.from({ length: 150_000 }, (_, i) => point(40 + Math.sin(i / 900) / 10, -4 + i / 50_000))])
  trackPointNear([big], worldPoint(40, -3), pixels(14))
  const start = performance.now()
  for (let n = 0; n < 20; n++) trackPointNear([big], worldPoint(40 + n / 200, -3), pixels(14))
  assert.ok((performance.now() - start) / 20 < 8)
})
