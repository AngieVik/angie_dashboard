import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { URL } from 'node:url'
import { TextDecoder } from 'node:util'
import { parseGpx } from '../../src/features/map/gpxParser.ts'
import { getGpxMetrics } from '../../src/features/map/gpxMetrics.ts'
import { parseGpxDocument } from '../../src/features/map/gpxDocument.ts'
import { createHash } from 'node:crypto'

// GPX reales de Angie (de terceros: no van al repositorio). Si la carpeta no está, se salta.
const folder = new URL('../../docs/.temp/gpx_prueba/', import.meta.url)
// archivo: [líneas, puntos (con wpt), waypoints, km, huella de lo que pinta el mapa] medidos el 17-12-2026 con el lector
// anterior al modelo completo: la huella demuestra que el paso 1 no cambia ni un punto.
const expected = {
  'IM 70.3 Málaga - ZOOT Bike Course.gpx': [1, 1804, 4, 90.34, '59f1b0e4b04e5e41'],
  'IRONMAN 70.3 Málaga - HOKA Run Course .gpx': [1, 369, 9, 21.10, '556f35b4f2d9c7a4'],
  'IRONMAN 70.3 Málaga - ROKA Swim Course.gpx': [1, 23, 0, 1.90, '9e209ca9d1fc553e'],
  'LA-DESERTICA-VlII-MARCHADORES-2026-v.1-1.gpx': [1, 7899, 0, 70.95, '0e37b0ac359a1316'],
  'LA_DESERTICA_VlII_MTB_2026-v.1.gpx': [1, 9097, 0, 109.05, 'b61439208472c506'],
  'SECTOR BICICLETA 20 KILOMETROS (3 vuelta).gpx': [1, 60, 2, 6.43, '7cc7fc22f65d95d5'],
  'mini-trail-y-senderismo-iii-cxm-trail-ciudad-de-adra-.gpx': [1, 8585, 0, 13.84, '9d7ecc42172e04a0'],
  'puente-del-cautivo-mirador-sobre-desierto-de-tabernas-y-cerr.gpx': [1, 1974, 5, 11.09, '165f3ffd6281a80c'],
  'ss2-mojacar-circuito-almeria.gpx': [1, 6381, 4, 76.88, '3f27f1758e9c549f'],
  'ss3-skoda-we-love-cycling-alto-de-velefique.gpx': [1, 8019, 3, 100.24, '2333dd1e10977fd2'],
  'ss4-circuito-almeria-mojacar.gpx': [1, 4665, 4, 62.14, '6dc99b7d1744b134'],
  'trail-largo-iii-cxm-trail-ciudad-de-adra.gpx': [1, 19302, 0, 25.31, 'cc473c769d7d5d99'],
}

describe('batería real (docs/.temp/gpx_prueba)', { skip: existsSync(folder) ? false : 'no está docs/.temp/gpx_prueba/' }, () => {
  for (const [name, [lines, points, waypointCount, km, fingerprint]] of Object.entries(expected)) {
    test(name, { skip: existsSync(new URL(name, folder)) ? false : 'archivo ausente' }, () => {
      const bytes = readFileSync(new URL(name, folder))
      // Igual que el worker (TextDecoder quita el BOM) y también con el texto tal cual.
      for (const text of [new TextDecoder().decode(bytes), bytes.toString('utf8')]) {
        const data = parseGpx(text)
        assert.deepEqual([data.lines.length, data.pointCount, data.waypoints.length], [lines, points, waypointCount])
        assert.ok(Math.abs(getGpxMetrics(data).totalMeters / 1000 - km) < 0.01)
        // El icono y la descripción (paso 9) son posteriores a la huella.
        const waypoints = data.waypoints.map(point => Object.fromEntries(Object.entries(point).filter(([key]) => key !== 'icon' && key !== 'text')))
        const hash = createHash('sha256').update(JSON.stringify({ lines: data.lines, waypoints, pointCount: data.pointCount })).digest('hex').slice(0, 16)
        assert.equal(hash, fingerprint)
      }
    })
  }
})

describe('batería real: lo que conserva el modelo', { skip: existsSync(folder) ? false : 'no está docs/.temp/gpx_prueba/' }, () => {
  const read = name => parseGpxDocument(new TextDecoder().decode(readFileSync(new URL(name, folder))))
  test('Strava: tipo de track y avituallamientos con su km', { skip: !existsSync(new URL('IM 70.3 Málaga - ZOOT Bike Course.gpx', folder)) }, () => {
    const doc = read('IM 70.3 Málaga - ZOOT Bike Course.gpx')
    assert.equal(doc.creator, 'StravaGPX'); assert.equal(doc.tracks[0].type, 'cycling')
    assert.deepEqual(doc.waypoints.map(point => point.desc).slice(0, 3), ['km 18', 'km 36', 'km 56'])
    assert.equal(doc.waypoints[0].sym, 'Water Source'); assert.equal(doc.metadata.copyright?.author, 'OpenStreetMap contributors')
  })
  test('CompeGPS: extensiones del track con color rojo', { skip: !existsSync(new URL('LA_DESERTICA_VlII_MTB_2026-v.1.gpx', folder)) }, () => {
    const doc = read('LA_DESERTICA_VlII_MTB_2026-v.1.gpx')
    assert.match(doc.tracks[0].extra.join(''), /DisplayColor>Red</)
    assert.equal(doc.metadata.bounds?.maxLatitude, 36.957544)
  })
  test('Wikiloc: enlace de la ruta y nombres de los waypoints', { skip: !existsSync(new URL('puente-del-cautivo-mirador-sobre-desierto-de-tabernas-y-cerr.gpx', folder)) }, () => {
    const doc = read('puente-del-cautivo-mirador-sobre-desierto-de-tabernas-y-cerr.gpx')
    assert.equal(doc.waypoints[0].name, 'Puente del Cautivo')
    assert.match(doc.metadata.links?.[0]?.href ?? '', /^https:\/\/www\.wikiloc\.com\//)
  })
})
