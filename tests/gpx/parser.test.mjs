import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { parseGpx } from '../../src/features/map/gpxParser.ts'
import { getGpxMetrics } from '../../src/features/map/gpxMetrics.ts'
import { getGpxProfile } from '../../src/features/map/gpxProfile.ts'
import { TextDecoder, TextEncoder } from 'node:util'
import * as gpx from './fixtures.mjs'

const metersNorth = 0.001 * Math.PI / 180 * 6_371_000 // ~111,2 m por milésima de grado de latitud
const near = (actual, expected, tolerance = 0.5) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≉ ${expected}`)

describe('lector GPX: lo que lee hoy', () => {
  test('track básico: puntos, altitud, hora, distancia y desnivel', () => {
    const data = parseGpx(gpx.basic)
    assert.equal(data.lines.length, 1); assert.equal(data.pointCount, 3); assert.equal(data.waypoints.length, 0)
    assert.deepEqual(data.lines[0][1], { latitude: 36.801, longitude: -2.46, elevation: 20, time: '2026-03-18T07:01:00Z' })
    near(getGpxMetrics(data).totalMeters, 2 * metersNorth)
    const profile = getGpxProfile(data)
    assert.equal(profile.ascent, 10); assert.equal(profile.descent, 5); assert.equal(profile.minimum, 10); assert.equal(profile.maximum, 20)
  })
  test('CompeGPS: BOM y extensiones no impiden leer; un punto sin hora queda sin hora', () => {
    const data = parseGpx(gpx.compegps)
    assert.equal(data.pointCount, 3)
    assert.equal(data.lines[0][1].time, undefined); assert.equal(data.lines[0][1].elevation, 20.1)
    assert.equal(data.lines[0][0].time, '2023-10-21T06:00:00.001Z')
  })
  test('el BOM también se acepta si llega como texto (no solo vía TextDecoder)', () => {
    assert.equal(gpx.compegps.charCodeAt(0), 0xfeff)
    assert.doesNotThrow(() => parseGpx(gpx.compegps))
    assert.equal(parseGpx(new TextDecoder().decode(new TextEncoder().encode(gpx.compegps))).pointCount, 3)
  })
  test('Strava: sin horas, altitud negativa y waypoint con su nombre', () => {
    const data = parseGpx(gpx.strava)
    assert.equal(data.lines[0][1].elevation, -0.25); assert.equal(data.lines[0][0].time, undefined)
    assert.equal(data.waypoints.length, 1); assert.equal(data.waypoints[0].name, 'AID STATION 1')
  })
  test('Wikiloc: horas con nanosegundos se conservan tal cual', () => {
    const data = parseGpx(gpx.wikilocPlanned)
    assert.equal(data.lines[0][0].time, '2026-09-22T15:31:36.922952192Z')
    assert.equal(data.waypoints[0].name, 'EH12'); assert.equal(data.waypoints[0].elevation, 5)
  })
  test('horas que retroceden no rompen distancias ni perfil', () => {
    const data = parseGpx(gpx.reversedTimes)
    assert.equal(data.pointCount, 3); assert.ok(Number.isFinite(getGpxMetrics(data).totalMeters))
    assert.equal(data.lines[0][2].time, '2022-06-01T10:00:00Z')
  })
  test('puntos repetidos: tramos de 0 m sin NaN', () => {
    const data = parseGpx(gpx.repeatedPoints), metrics = getGpxMetrics(data)
    assert.deepEqual(metrics.distances[0].map(d => Math.round(d)), [0, 0, Math.round(metersNorth), Math.round(metersNorth)])
    assert.equal(getGpxProfile(data).ascent, 2)
  })
  test('cada trkseg es una línea aparte y la distancia no inventa el hueco', () => {
    const data = parseGpx(gpx.segmentsAndRoute)
    assert.equal(data.lines.length, 3) // 2 trkseg + 1 rte: el mapa los pinta igual; el modelo los distingue (gpxDocument.test.mjs)
    near(getGpxMetrics(data).totalMeters, 3 * metersNorth, 1)
  })
  test('GPX 1.0', () => { assert.equal(parseGpx(gpx.gpx10).pointCount, 2) })
  test('rechazos con mensaje claro', () => {
    assert.throws(() => parseGpx(gpx.invalid.dtd), /DTD/)
    assert.throws(() => parseGpx(gpx.invalid.coordinates), /coordenadas inválidas/)
    assert.throws(() => parseGpx(gpx.invalid.version), /1\.0 y 1\.1/)
    assert.throws(() => parseGpx(gpx.invalid.namespace), /espacio de nombres/)
    assert.throws(() => parseGpx(gpx.invalid.empty), /no contiene/)
    assert.throws(() => parseGpx(gpx.invalid.notGpx), /no es un GPX válido/)
    assert.throws(() => parseGpx(gpx.invalid.broken), /no es un GPX válido/)
  })
})
