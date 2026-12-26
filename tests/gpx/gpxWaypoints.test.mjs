import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { parseGpxDocument, toGpxData } from '../../src/features/map/gpxDocument.ts'
import { writeGpxDocument } from '../../src/features/map/gpxWriter.ts'
import { createdTrackGpx, readPlan, straightPlan } from '../../src/features/map/gpxPlan.ts'
import { packGpx, unpackGpx } from '../../src/features/map/gpxTransfer.ts'
import { prepareGpxDisplay } from '../../src/features/map/gpxDisplayGeometry.ts'
import { DEFAULT_WAYPOINT_ICON, WAYPOINT_ICONS, gpxWithWaypoints, movedWaypoint, newWaypoint, planWithWaypoints, waypointIcon, waypointText, withWaypointIcon, withWaypointName, withWaypointText } from '../../src/features/map/gpxWaypoints.ts'
import * as gpx from './fixtures.mjs'

const reread = document => parseGpxDocument(writeGpxDocument(document))

describe('waypoints (paso 9)', () => {
  test('cada icono vuelve igual al reabrir, con su símbolo de Garmin', () => {
    let document = parseGpxDocument(gpx.strava)
    for (const icon of WAYPOINT_ICONS) {
      document = reread(gpxWithWaypoints(document, list => list.map(item => withWaypointIcon(item, icon))))
      assert.equal(waypointIcon(document.waypoints[0]), icon)
      assert.ok(document.waypoints[0].sym)
    }
    // Cambiarlo muchas veces no acumula extensiones.
    assert.equal(writeGpxDocument(document).match(/gpx:waypoint:1/g).length, 1)
  })
  test('los símbolos de otras aplicaciones salen con su icono; los desconocidos, con la chincheta y sin tocarse', () => {
    const [water] = parseGpxDocument(gpx.strava).waypoints
    assert.equal(waypointIcon(water), 'hydration')
    assert.equal(waypointIcon({ sym: 'Flag, Blue' }), DEFAULT_WAYPOINT_ICON)
    assert.equal(waypointIcon({}), DEFAULT_WAYPOINT_ICON)
    const custom = gpxWithWaypoints(parseGpxDocument(gpx.strava), list => list.map(item => ({ ...item, sym: 'Mi símbolo' })))
    assert.equal(reread(custom).waypoints[0].sym, 'Mi símbolo')
  })
  test('si otra aplicación cambia el símbolo, manda el símbolo', () => {
    const point = withWaypointIcon({ latitude: 1, longitude: 2 }, 'aed')
    assert.equal(waypointIcon(point), 'aed')
    assert.equal(waypointIcon({ ...point, sym: 'Campground' }), 'tent')
  })
  test('cambiar el icono conserva las demás extensiones y el type que repetía el símbolo', () => {
    const point = { latitude: 1, longitude: 2, sym: 'Water Source', type: 'Water Source', extra: ['<a xmlns="urn:otra">1</a>'] }
    const next = withWaypointIcon(withWaypointIcon(point, 'aed'), 'refreshment')
    assert.equal(next.type, 'Food Source'); assert.equal(next.extra.length, 2); assert.equal(next.extra[0], point.extra[0])
    assert.equal(withWaypointIcon({ ...point, type: 'otro' }, 'aed').type, 'otro')
  })
  test('descripción: se ve el comentario si no hay otra; al cambiarla, el comentario repetido cambia con ella', () => {
    const [wikiloc] = parseGpxDocument(gpx.wikilocPlanned).waypoints
    assert.equal(waypointText({ cmt: 'Solo comentario' }), 'Solo comentario')
    const changed = withWaypointText(wikiloc, ' Agua y fruta ')
    assert.deepEqual([changed.desc, changed.cmt], ['Agua y fruta', 'Agua y fruta'])
    const other = withWaypointText({ ...wikiloc, cmt: 'Nota' }, '')
    assert.equal('desc' in other, false); assert.equal(other.cmt, 'Nota')
    assert.equal(waypointText(withWaypointText({ latitude: 1, longitude: 2, cmt: 'x' }, '')), undefined)
    assert.equal('name' in withWaypointName(wikiloc, ' '), false)
  })
  test('nuevo: nombre libre; mover quita la altitud y la hora de antes', () => {
    const list = [{ latitude: 1, longitude: 1, name: 'W2' }]
    const added = newWaypoint({ latitude: 3, longitude: 4 }, list)
    assert.equal(added.name, 'W3')
    const [moved] = movedWaypoint([{ latitude: 1, longitude: 1, name: 'A', elevation: 5, time: '2026-01-01T00:00:00Z' }], 0, { latitude: 2, longitude: 2 })
    assert.deepEqual(moved, { latitude: 2, longitude: 2, name: 'A' })
  })
  test('GPX importado: añadir y quitar ajusta el recuento y no toca el track', () => {
    const before = parseGpxDocument(gpx.strava), next = gpxWithWaypoints(before, list => [...list, newWaypoint({ latitude: 36.9, longitude: -2.4 }, list)])
    assert.equal(next.pointCount, before.pointCount + 1); assert.deepEqual(next.tracks, before.tracks)
    assert.equal(before.waypoints.length, 1)
    assert.equal(reread(next).waypoints.length, 2)
  })
  test('track creado: icono y descripción vuelven con su plan', () => {
    const plan = planWithWaypoints(straightPlan([{ latitude: 37, longitude: -3 }, { latitude: 37.01, longitude: -3 }]), list =>
      [...list, withWaypointText(withWaypointIcon(newWaypoint({ latitude: 37.005, longitude: -3 }, list), 'aed'), 'Junto a la fuente')])
    const again = readPlan(parseGpxDocument(createdTrackGpx(plan)))
    assert.equal(waypointIcon(again.waypoints[0]), 'aed'); assert.equal(again.waypoints[0].desc, 'Junto a la fuente')
  })
  test('el mapa recibe el icono y la descripción a través del worker', async () => {
    const data = toGpxData(parseGpxDocument(gpx.strava))
    prepareGpxDisplay(data)
    const [point] = (await unpackGpx(packGpx(data))).waypoints
    assert.deepEqual([point.name, point.icon, point.text], ['AID STATION 1', 'hydration', 'km 18'])
  })
})
