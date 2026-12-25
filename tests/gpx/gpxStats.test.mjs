import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { URL } from 'node:url'
import { TextDecoder } from 'node:util'
import { parseGpx } from '../../src/features/map/gpxParser.ts'
import { classifyTimes, getGpxStats, smoothedClimb } from '../../src/features/map/gpxStats.ts'
import { basic, reversedTimes } from './fixtures.mjs'

const START = Date.parse('2026-05-01T08:00:00Z')
// Puntos hacia el norte: `metres[i]` = avance y `seconds[i]` = segundos desde la salida (1° de latitud ≈ 111 195 m).
function line(metres, seconds, elevations = []) {
  let latitude = 36.8
  return metres.map((step, index) => {
    latitude += step / 111195
    return { latitude, longitude: -2.46, ...(elevations[index] === undefined ? {} : { elevation: elevations[index] }),
      ...(seconds[index] === undefined ? {} : { time: new Date(START + seconds[index] * 1000).toISOString() }) }
  })
}
const range = (count, value) => Array.from({ length: count }, (_, index) => value(index))

describe('desnivel', () => {
  test('suaviza el ruido como gpxpy (0,3 · 0,4 · 0,3)', () => {
    // Sierra de ±2 m: en bruto suma 40 m de subida; suavizada apenas queda.
    const saw = range(21, index => 100 + (index % 2 ? 2 : -2))
    const raw = saw.slice(1).reduce((sum, value, index) => sum + Math.max(0, value - saw[index]), 0)
    const { ascent } = smoothedClimb(saw)
    assert.equal(raw, 40)
    assert.ok(ascent < raw / 3, `suavizado ${ascent}`)
  })
  test('una subida limpia no pierde metros', () => {
    const { ascent, descent } = smoothedClimb(range(11, index => 100 + index * 10))
    assert.ok(Math.abs(ascent - 100) < 1e-9)
    assert.equal(descent, 0)
  })
  test('guarda la suma en bruto aparte', () => {
    const stats = getGpxStats(parseGpx(basic))
    assert.ok(stats.rawAscent >= stats.ascent)
  })
})

describe('fiabilidad de las horas', () => {
  test('sin horas', () => assert.equal(classifyTimes([line([0, 10, 10], [])]).quality, 'sinHoras'))
  test('grabación real: tiempos y velocidad', () => {
    // Paseo con ritmo variable (3-6 km/h) y una parada de 5 min.
    const steps = range(60, index => index === 0 ? 0 : 8 + (index % 7) * 1.5)
    const times = []; let t = 0
    for (let index = 0; index < 60; index++) { t += index === 0 ? 0 : index === 30 ? 300 : 7 + (index % 5); times.push(t) }
    steps[30] = 0
    const result = classifyTimes([line(steps, times)])
    assert.equal(result.quality, 'reales')
    assert.equal(result.totalSeconds, t)
    assert.equal(result.movingSeconds, t - 300)
    assert.ok(result.movingSpeed > 0)
  })
  test('hora que retrocede = desordenadas', () => {
    assert.equal(classifyTimes([line([0, 10, 10, 10], [0, 10, 5, 20])]).quality, 'desordenadas')
    assert.equal(getGpxStats(parseGpx(reversedTimes)).time.quality, 'desordenadas')
  })
  test('puntos sin hora = incoherentes', () => {
    const result = classifyTimes([line([0, 10, 10, 10], [0, 10, undefined, 30])])
    assert.equal(result.quality, 'incoherentes')
    assert.equal(result.reason, '1 puntos sin hora.')
  })
  test('horas repetidas en movimiento = incoherentes', () => {
    const times = range(50, index => index - (index % 10 === 5 ? 1 : 0))
    assert.equal(classifyTimes([line(range(50, () => 2), times)]).quality, 'incoherentes')
  })
  test('una hora cada 10 s con saltos de velocidad = inventadas', () => {
    const steps = range(100, index => index === 0 ? 0 : index % 4 === 0 ? 200 : 15)
    assert.equal(classifyTimes([line(steps, range(100, index => index * 10))]).quality, 'inventadas')
  })
  test('velocidad constante = inventadas', () => {
    // 12 km/h exactos con puntos irregulares: horas repartidas por un editor.
    const steps = range(100, index => index === 0 ? 0 : 5 + (index % 9) * 4)
    let t = 0
    const times = steps.map(step => (t += step / (12 / 3.6)))
    const result = classifyTimes([line(steps, times)])
    assert.equal(result.quality, 'inventadas')
    assert.match(result.reason, /12 km\/h/)
  })
})

// GPX reales de Angie (de terceros: no van al repositorio). Referencia: gpxpy 1.6 (get_uphill_downhill y
// get_moving_data), calculado el 17-12-2026. archivo: [D+, D−, calidad de las horas, segundos en movimiento de gpxpy]
const folder = new URL('../../docs/.temp/gpx_prueba/', import.meta.url)
const reference = {
  'IM 70.3 Málaga - ZOOT Bike Course.gpx': [333, 333, 'sinHoras'],
  'IRONMAN 70.3 Málaga - HOKA Run Course .gpx': [130, 138, 'sinHoras'],
  'IRONMAN 70.3 Málaga - ROKA Swim Course.gpx': [2, 3, 'sinHoras'],
  'LA-DESERTICA-VlII-MARCHADORES-2026-v.1-1.gpx': [2474, 2487, 'inventadas'],
  'LA_DESERTICA_VlII_MTB_2026-v.1.gpx': [4292, 4304, 'incoherentes'],
  'SECTOR BICICLETA 20 KILOMETROS (3 vuelta).gpx': [11, 11, 'inventadas'],
  'mini-trail-y-senderismo-iii-cxm-trail-ciudad-de-adra-.gpx': [712, 716, 'reales', 8358],
  'puente-del-cautivo-mirador-sobre-desierto-de-tabernas-y-cerr.gpx': [627, 621, 'reales', 11430],
  'ss2-mojacar-circuito-almeria.gpx': [2260, 1702, 'inventadas'],
  'ss3-skoda-we-love-cycling-alto-de-velefique.gpx': [2693, 2693, 'desordenadas'],
  'ss4-circuito-almeria-mojacar.gpx': [853, 1411, 'inventadas'],
  'trail-largo-iii-cxm-trail-ciudad-de-adra.gpx': [1457, 1452, 'reales', 18390],
}
describe('batería real frente a gpxpy', { skip: existsSync(folder) ? false : 'no está docs/.temp/gpx_prueba/' }, () => {
  for (const [name, [ascent, descent, quality, moving]] of Object.entries(reference)) {
    test(name, { skip: existsSync(new URL(name, folder)) ? false : 'archivo ausente' }, () => {
      const stats = getGpxStats(parseGpx(new TextDecoder().decode(readFileSync(new URL(name, folder)))))
      assert.ok(Math.abs(stats.ascent - ascent) <= 1, `D+ ${stats.ascent}`)
      assert.ok(Math.abs(stats.descent - descent) <= 1, `D− ${stats.descent}`)
      assert.equal(stats.time.quality, quality)
      if (moving === undefined) assert.equal(stats.time.movingSeconds, undefined)
      else assert.ok(Math.abs(stats.time.movingSeconds - moving) / moving <= 0.01, `en movimiento ${stats.time.movingSeconds}`)
    })
  }
})
