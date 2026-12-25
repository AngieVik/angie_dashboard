import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { parseGpxDocument } from '../../src/features/map/gpxDocument.ts'
import { writeGpxDocument } from '../../src/features/map/gpxWriter.ts'
import { gpxPaths, insertGpxPoint, moveGpxPoint, removeGpxPoint, reverseGpxDocument, splitGpxDocument, trimGpxDocument, joinGpxDocuments } from '../../src/features/map/gpxPointEdit.ts'

// Paso 6b (24-12): editar los puntos de un GPX importado sin perder lo demás.
const SOURCE = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Otra app" xmlns="http://www.topografix.com/GPX/1/1" xmlns:x="urn:x">
  <metadata><name>Importado</name><bounds minlat="36.8" minlon="-2.47" maxlat="36.81" maxlon="-2.45"/></metadata>
  <wpt lat="36.805" lon="-2.46"><name>Avituallamiento</name></wpt>
  <trk><name>Vuelta</name>
    <trkseg>
      <trkpt lat="36.80" lon="-2.47"><ele>100</ele><time>2024-05-01T10:00:00Z</time><extensions><x:hr>120</x:hr></extensions></trkpt>
      <trkpt lat="36.80" lon="-2.46"><ele>200</ele><time>2024-05-01T10:10:00Z</time></trkpt>
      <trkpt lat="36.81" lon="-2.45"><ele>150</ele><time>2024-05-01T10:20:00Z</time></trkpt>
    </trkseg>
    <trkseg><trkpt lat="36.81" lon="-2.44"/><trkpt lat="36.82" lon="-2.44"/></trkseg>
  </trk>
  <rte><name>Plan</name><rtept lat="36.9" lon="-2.4"/><rtept lat="36.91" lon="-2.41"/></rte>
</gpx>`
const source = () => parseGpxDocument(SOURCE)

describe('editar puntos de un GPX importado (paso 6b)', () => {
  test('trazos: cada segmento de track y luego cada ruta', () => {
    assert.deepEqual(gpxPaths(source()).map(path => [path.ref, path.points.length]), [
      [{ kind: 'trk', track: 0, segment: 0 }, 3], [{ kind: 'trk', track: 0, segment: 1 }, 2], [{ kind: 'rte', route: 0 }, 2]])
  })
  test('mover conserva altitud, hora y extensiones del punto, y no toca el original', () => {
    const original = source(), moved = moveGpxPoint(original, 0, 0, { latitude: 36.799, longitude: -2.471 })
    const point = moved.tracks[0].segments[0].points[0]
    assert.equal(point.latitude, 36.799); assert.equal(point.elevation, 100); assert.equal(point.time, '2024-05-01T10:00:00Z')
    assert.deepEqual(point.extra, original.tracks[0].segments[0].points[0].extra)
    assert.equal(original.tracks[0].segments[0].points[0].latitude, 36.8)
    assert.equal(moved.tracks[0].segments[1], original.tracks[0].segments[1], 'el resto se comparte sin copiar')
    assert.equal(moved.metadata.bounds.minLatitude, 36.799, 'la caja se recalcula')
  })
  test('insertar interpola altitud y hora entre sus vecinos', () => {
    const inserted = insertGpxPoint(source(), 0, 0, { latitude: 36.8, longitude: -2.465 })
    const points = inserted.tracks[0].segments[0].points
    assert.equal(points.length, 4)
    assert.equal(points[1].elevation, 150)
    assert.equal(points[1].time, '2024-05-01T10:05:00Z')
    assert.equal(inserted.pointCount, source().pointCount + 1)
    const plain = insertGpxPoint(source(), 1, 0, { latitude: 36.815, longitude: -2.44 })
    assert.deepEqual(plain.tracks[0].segments[1].points[1], { latitude: 36.815, longitude: -2.44 }, 'sin altitud ni hora si los vecinos no las tienen')
  })
  test('borrar: en tracks y rutas; nunca menos de dos puntos', () => {
    assert.equal(removeGpxPoint(source(), 0, 1).tracks[0].segments[0].points.length, 2)
    assert.throws(() => removeGpxPoint(source(), 2, 0), /al menos dos puntos/)
    assert.throws(() => removeGpxPoint(source(), 1, 0), /al menos dos puntos/)
  })
  test('el resultado se escribe como GPX 1.1 y conserva waypoints, ruta y extensiones', () => {
    const edited = removeGpxPoint(insertGpxPoint(moveGpxPoint(source(), 2, 1, { latitude: 36.92, longitude: -2.42 }), 0, 1, { latitude: 36.805, longitude: -2.455 }), 0, 0)
    const again = parseGpxDocument(writeGpxDocument(edited))
    assert.equal(again.waypoints[0].name, 'Avituallamiento')
    assert.equal(again.routes[0].points[1].latitude, 36.92)
    assert.equal(again.tracks[0].segments[0].points.length, 3)
    assert.equal(again.tracks[0].segments[0].points[1].time, '2024-05-01T10:15:00Z')
    const kept = parseGpxDocument(writeGpxDocument(moveGpxPoint(source(), 0, 1, { latitude: 36.801, longitude: -2.46 })))
    assert.match(kept.tracks[0].segments[0].points[0].extra.join(''), /hr/)
  })
})

describe('invertir un GPX importado (paso 6c)', () => {
  test('segmentos y puntos al revés; las horas se reflejan y siguen creciendo', () => {
    const reversed = reverseGpxDocument(source()), [first, second] = reversed.tracks[0].segments
    assert.deepEqual(first.points.map(point => point.longitude), [-2.44, -2.44], 'el último segmento va primero')
    assert.deepEqual(second.points.map(point => point.longitude), [-2.45, -2.46, -2.47])
    assert.deepEqual(second.points.map(point => point.time), ['2024-05-01T10:00:00Z', '2024-05-01T10:10:00Z', '2024-05-01T10:20:00Z'])
    assert.deepEqual(second.points.map(point => point.elevation), [150, 200, 100], 'cada punto conserva su altitud')
    assert.match(second.points[2].extra.join(''), /hr/, 'y sus extensiones')
    assert.deepEqual(reversed.routes[0].points.map(point => point.latitude), [36.91, 36.9])
    assert.equal(reversed.waypoints[0].name, 'Avituallamiento')
  })
  test('con horas desordenadas cada punto conserva la suya', () => {
    const messy = parseGpxDocument(SOURCE.replace('10:10:00Z', '09:00:00Z'))
    const points = reverseGpxDocument(messy).tracks[0].segments[1].points
    assert.deepEqual(points.map(point => point.time), ['2024-05-01T10:20:00Z', '2024-05-01T09:00:00Z', '2024-05-01T10:00:00Z'])
  })
  test('invertir dos veces deja el documento como estaba', () => {
    assert.deepEqual(reverseGpxDocument(reverseGpxDocument(source())), source())
  })
})

describe('recortar, cortar y unir un GPX importado (paso 6d)', () => {
  const lats = points => points.map(point => point.latitude)
  test('recortar después quita lo posterior del track (también sus segmentos siguientes)', () => {
    const trimmed = trimGpxDocument(source(), 0, 1, 'end')
    assert.equal(trimmed.tracks[0].segments.length, 1)
    assert.deepEqual(lats(trimmed.tracks[0].segments[0].points), [36.8, 36.8])
    assert.equal(trimmed.routes[0].points.length, 2, 'la ruta no se toca')
    assert.equal(trimmed.pointCount, source().pointCount - 3)
    assert.equal(trimmed.metadata.bounds.maxLatitude, 36.91, 'la caja se recalcula')
  })
  test('recortar antes quita lo anterior del track (también sus segmentos previos)', () => {
    const doc = insertGpxPoint(source(), 1, 0, { latitude: 36.815, longitude: -2.44 })
    const trimmed = trimGpxDocument(doc, 1, 1, 'start')
    assert.equal(trimmed.tracks[0].segments.length, 1)
    assert.deepEqual(lats(trimmed.tracks[0].segments[0].points), [36.815, 36.82])
  })
  test('nunca deja un trazo con menos de dos puntos', () => {
    assert.throws(() => trimGpxDocument(source(), 0, 2, 'start'), /al menos dos puntos/)
    assert.throws(() => trimGpxDocument(source(), 0, 0, 'end'), /al menos dos puntos/)
  })
  test('cortar: dos partes que comparten el punto del corte; la segunda solo lleva su track y los waypoints', () => {
    const [first, second] = splitGpxDocument(source(), 0, 1, ' (2)')
    assert.deepEqual(lats(first.tracks[0].segments[0].points), [36.8, 36.8])
    assert.equal(first.routes.length, 1)
    assert.deepEqual(second.tracks[0].segments.map(segment => lats(segment.points)), [[36.8, 36.81], [36.81, 36.82]])
    assert.equal(second.routes.length, 0)
    assert.equal(second.waypoints.length, 1)
    assert.equal(second.metadata.name, 'Importado (2)')
    assert.equal(second.tracks[0].segments[0].points[0].time, '2024-05-01T10:10:00Z', 'cada punto conserva su hora')
    for (const part of [first, second]) parseGpxDocument(writeGpxDocument(part))
  })
  test('unir: el segundo sigue en el último segmento del primero, sin repetir el punto de unión', () => {
    const [first, second] = splitGpxDocument(source(), 0, 1, ' (2)')
    const joined = joinGpxDocuments(first, second)
    const last = joined.tracks[0].segments.at(-1).points
    assert.deepEqual(lats(last), [36.8, 36.8, 36.81, 36.81, 36.82], 'el punto del corte no se repite; el resto va seguido')
    assert.equal(joined.waypoints.length, 1, 'el waypoint que tenían las dos partes no se repite')
    assert.equal(joined.routes.length, 1)
  })
})
