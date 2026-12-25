import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { parseGpxDocument, toGpxData } from '../../src/features/map/gpxDocument.ts'
import { parseGpx } from '../../src/features/map/gpxParser.ts'
import * as gpx from './fixtures.mjs'

describe('modelo GPX completo (paso 1)', () => {
  test('distingue la ruta planificada (rte) del track grabado (trk)', () => {
    const doc = parseGpxDocument(gpx.segmentsAndRoute)
    assert.equal(doc.routes.length, 1); assert.equal(doc.routes[0].name, 'Plan')
    assert.deepEqual(doc.routes[0].points.map(point => point.name), ['Salida', 'Meta'])
    assert.equal(doc.tracks.length, 1); assert.equal(doc.tracks[0].name, 'Grabado'); assert.equal(doc.tracks[0].segments.length, 2)
  })
  test('conserva metadata: nombre, autor, fecha y bounds', () => {
    assert.deepEqual(parseGpxDocument(gpx.strava).metadata, { name: 'Recorrido bici', author: { name: 'Organización' } })
    const compe = parseGpxDocument(gpx.compegps).metadata
    assert.equal(compe.time, '2023-10-21T10:47:45.000Z')
    assert.deepEqual(compe.bounds, { minLatitude: 36.8, minLongitude: -2.47, maxLatitude: 36.81, maxLongitude: -2.46 })
  })
  test('conserva nombre, cmt, desc y type del track («cycling»)', () => {
    assert.equal(parseGpxDocument(gpx.strava).tracks[0].type, 'cycling')
    const track = parseGpxDocument(gpx.wikilocPlanned).tracks[0]
    assert.deepEqual([track.name, track.cmt, track.desc], ['SS2 de prueba - Wikiloc', 'Etapa', 'Etapa'])
  })
  test('conserva desc, cmt, sym y type de los waypoints («km 18», «Water Source»)', () => {
    const [aid] = parseGpxDocument(gpx.strava).waypoints
    assert.deepEqual(aid, { latitude: 36.8005, longitude: -2.46, name: 'AID STATION 1', desc: 'km 18', type: 'Water Source', sym: 'Water Source' })
    const [control] = parseGpxDocument(gpx.wikilocPlanned).waypoints
    assert.deepEqual([control.cmt, control.desc, control.time], ['Control', 'Control', '2026-09-22T15:31:46.922952192Z'])
  })
  test('conserva las extensiones tal cual y en su orden (color, grosor, TwoNav)', () => {
    const [extensions] = parseGpxDocument(gpx.compegps).tracks[0].extra
    assert.match(extensions, /^<extensions[\s>]/)
    assert.ok(extensions.indexOf('<width>4</width>') < extensions.indexOf('DisplayColor>Red<') && extensions.indexOf('DisplayColor>Red<') < extensions.indexOf('difficulty>2<'))
  })
  test('lo que no se interpreta (hdop, sat, campos de GPX 1.0) queda en extra', () => {
    const doc = parseGpxDocument('<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="1" lon="2"><ele>3</ele><sat>7</sat><hdop>1.2</hdop></wpt></gpx>')
    // Cada fragmento lleva su espacio de nombres declarado: se puede reescribir solo, sin depender del archivo original.
    assert.deepEqual(doc.waypoints[0].extra, ['<sat xmlns="http://www.topografix.com/GPX/1/1">7</sat>', '<hdop xmlns="http://www.topografix.com/GPX/1/1">1.2</hdop>'])
    const old = parseGpxDocument('<gpx version="1.0" xmlns="http://www.topografix.com/GPX/1/0"><name>Viejo</name><url>http://a.es</url><wpt lat="1" lon="2"><speed>3</speed></wpt></gpx>')
    assert.equal(old.version, '1.0'); assert.equal(old.metadata.name, 'Viejo')
    assert.equal(old.extra.length, 1); assert.match(old.extra[0], /^<url/)
    assert.match(old.waypoints[0].extra[0], /^<speed/)
  })
  test('lo que pinta el mapa sale igual que con el lector de siempre', () => {
    for (const sample of [gpx.basic, gpx.compegps, gpx.strava, gpx.wikilocPlanned, gpx.reversedTimes, gpx.repeatedPoints, gpx.segmentsAndRoute, gpx.gpx10]) {
      assert.deepEqual(toGpxData(parseGpxDocument(sample)), parseGpx(sample))
    }
  })
  test('el nombre largo de un track no se limita (como antes); el de un punto sí', () => {
    const long = 'x'.repeat(201)
    assert.equal(parseGpxDocument(`<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${long}</name><trkseg><trkpt lat="1" lon="1"/></trkseg></trk></gpx>`).tracks[0].name, long)
    assert.throws(() => parseGpxDocument(`<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="1" lon="1"><name>${long}</name></wpt></gpx>`), /200 caracteres/)
  })
})
