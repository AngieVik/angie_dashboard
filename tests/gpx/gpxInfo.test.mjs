import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { URL } from 'node:url'
import { TextDecoder } from 'node:util'
import { parseGpx } from '../../src/features/map/gpxParser.ts'
import { describeGpx, plainText } from '../../src/features/map/gpxInfo.ts'
import { packGpx, unpackGpx } from '../../src/features/map/gpxTransfer.ts'
import { strava, wikilocPlanned } from './fixtures.mjs'

const rows = data => Object.fromEntries(describeGpx(data.info, data.waypoints.length).map(row => [row.label, row.value]))
const doc = (creator, body) => `<?xml version="1.0"?><gpx version="1.1" creator="${creator}" xmlns="http://www.topografix.com/GPX/1/1">${body}<trk><trkseg><trkpt lat="36.8" lon="-2.46"/><trkpt lat="36.801" lon="-2.46"/></trkseg></trk></gpx>`

describe('datos del GPX (paso 4b)', () => {
  test('Strava: nombre, tipo traducido, origen y contenido', () => {
    const data = parseGpx(strava)
    assert.deepEqual(rows(data), { Nombre: 'Recorrido bici', Tipo: 'Ciclismo', Autor: 'Organización', Origen: 'pruebas', Contenido: '1 track · 1 waypoint' })
  })
  test('Wikiloc: quita su firma del nombre y conserva el original en el title', () => {
    const data = parseGpx(wikilocPlanned.replace('creator="pruebas"', 'creator="Wikiloc - https://www.wikiloc.com"'))
    const name = describeGpx(data.info, 0).find(row => row.label === 'Nombre')
    assert.deepEqual(name, { label: 'Nombre', value: 'SS2 de prueba', title: 'SS2 de prueba - Wikiloc' })
    assert.equal(rows(data).Descripción, 'Etapa')
  })
  test('nombre del track cortado con «...»: usa el de metadata', () => {
    const data = parseGpx(doc('Wikiloc - https://www.wikiloc.com', '<metadata><name>Wikiloc - Un nombre muy largo entero</name></metadata>')
      .replace('<trk>', '<trk><name>Un nombre muy lar... - Wikiloc</name>'))
    assert.equal(rows(data).Nombre, 'Un nombre muy largo entero')
  })
  test('la descripción con HTML se queda en texto plano', () => {
    assert.equal(plainText('<p>Salida <b>neutralizada</b>&nbsp;km 3</p><p>Agua &amp; fruta<br/>Meta</p><script>x</script>'), 'Salida neutralizada km 3\nAgua & fruta\nMeta\nx')
    const data = parseGpx(doc('pruebas', '<metadata><desc>&lt;b&gt;Hola&lt;/b&gt; mundo</desc></metadata>'))
    assert.equal(rows(data).Descripción, 'Hola mundo')
  })
  test('sin datos descriptivos solo queda el contenido', () => {
    assert.deepEqual(rows(parseGpx(doc('pruebas', ''))), { Origen: 'pruebas', Contenido: '1 track' })
  })
  test('los datos viajan del worker a la app', async () => {
    const data = parseGpx(strava)
    assert.deepEqual((await unpackGpx(packGpx(data))).info, data.info)
  })
})

const folder = new URL('../../docs/.temp/gpx_prueba/', import.meta.url)
// GPX reales de Angie (de terceros: no van al repositorio). archivo: [nombre mostrado, tipo, origen]
const expected = {
  'IM 70.3 Málaga - ZOOT Bike Course.gpx': ['IM 70.3 Málaga - ZOOT Bike Course', 'Ciclismo', 'Strava'],
  'IRONMAN 70.3 Málaga - ROKA Swim Course.gpx': ['IRONMAN 70.3 Málaga - ROKA Swim Course', 'Natación', 'Strava'],
  'LA_DESERTICA_VlII_MTB_2026-v.1.gpx': ['LA_DESÉRTICA_VlII_EDICIÓN_MTB_2026 v.0', undefined, 'CompeGPS'],
  'mini-trail-y-senderismo-iii-cxm-trail-ciudad-de-adra-.gpx': ['Mini Trail y senderismo III CxM Trail Ciudad de Adra.', undefined, 'Wikiloc'],
  'ss3-skoda-we-love-cycling-alto-de-velefique.gpx': ['SS3. Škoda We Love Cycling - Alto de Velefique', undefined, 'Wikiloc'],
}
describe('datos con la batería real', { skip: existsSync(folder) ? false : 'no está docs/.temp/gpx_prueba/' }, () => {
  for (const [name, [shown, type, origin]] of Object.entries(expected)) {
    test(name, { skip: existsSync(new URL(name, folder)) ? false : 'archivo ausente' }, () => {
      const result = rows(parseGpx(new TextDecoder().decode(readFileSync(new URL(name, folder)))))
      assert.deepEqual([result.Nombre, result.Tipo, result.Origen], [shown, type, origin])
    })
  }
})
