import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { URL, fileURLToPath } from 'node:url'
import { parseGpxDocument } from '../../src/features/map/gpxDocument.ts'
import { parseGpx } from '../../src/features/map/gpxParser.ts'
import { writeGpxDocument } from '../../src/features/map/gpxWriter.ts'
import { checkPlan, createdTrackGpx, insertPlanPoint, movePlanPoint, planGeometry, readPlan, removePlanPoint, reversePlan, routeDocument, trimPlan, joinPlans, withoutPlan, straightPlan } from '../../src/features/map/gpxPlan.ts'
import { describeGpx } from '../../src/features/map/gpxInfo.ts'
import { gpxExportName } from '../../src/features/map/gpxExport.ts'

const schema = new URL('../../docs/.temp/gpx_xsd/gpx.xsd', import.meta.url)
const canValidate = spawnSync('xmllint', ['--version']).status === 0 && existsSync(schema)
const valid = text => spawnSync('xmllint', ['--noout', '--schema', fileURLToPath(schema), '-'], { input: text, encoding: 'utf8' })

const controls = [{ latitude: 36.8, longitude: -2.46, name: 'Salida' }, { latitude: 36.805, longitude: -2.455 }, { latitude: 36.81, longitude: -2.46, name: 'Meta & <avituallamiento> "1"' }]
const routed = () => {
  const plan = straightPlan(controls)
  plan.legs[1] = { mode: 'enrutado', state: 'ok', profile: 'foot-hiking', points: [{ latitude: 36.807, longitude: -2.452, elevation: 120 }, { latitude: 36.809, longitude: -2.456 }] }
  return plan
}

describe('plan de un track creado (paso 5a)', () => {
  test('en recta: la geometría son los puntos de control', () => {
    assert.deepEqual(planGeometry(straightPlan(controls)).map(p => [p.latitude, p.longitude]), controls.map(p => [p.latitude, p.longitude]))
  })
  test('escribir → leer devuelve el mismo plan (recta y enrutado)', () => {
    for (const plan of [straightPlan(controls), routed()]) assert.deepEqual(readPlan(parseGpxDocument(createdTrackGpx(plan, { name: 'Prueba' }))), plan)
  })
  test('el mapa lo abre como un track normal, con su nombre', () => {
    const data = parseGpx(createdTrackGpx(routed(), { name: 'Trail corto', type: 'running', time: '2026-12-18T12:00:00.000Z' }))
    assert.equal(data.lines.length, 1)
    assert.equal(data.lines[0].length, 5)
    assert.equal(data.info.name, 'Trail corto')
    assert.equal(data.info.type, 'running')
  })
  test('el plan sobrevive a reescribir el GPX (exportar sin horas)', () => {
    const again = writeGpxDocument(parseGpxDocument(createdTrackGpx(routed())), { times: false })
    assert.deepEqual(readPlan(parseGpxDocument(again)), routed())
  })
  test('si otra aplicación cambió los puntos, el plan se descarta y queda la geometría', () => {
    const text = createdTrackGpx(routed()).replace('<trkpt lat="36.805"', '<trkpt lat="36.8051"')
    assert.equal(readPlan(parseGpxDocument(text)), undefined)
    assert.equal(parseGpx(text).lines[0].length, 5)
    const removed = createdTrackGpx(routed()).replace(/<trkpt lat="36.807"[^]*?<\/trkpt>/, '')
    assert.equal(readPlan(parseGpxDocument(removed)), undefined)
  })
  test('un GPX importado no tiene plan', () => {
    assert.equal(readPlan(parseGpxDocument('<?xml version="1.0"?><gpx version="1.1" creator="x" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg><trkpt lat="1" lon="1"/><trkpt lat="1.1" lon="1"/></trkseg></trk></gpx>')), undefined)
  })
  test('rechaza planes imposibles', () => {
    assert.throws(() => checkPlan(straightPlan(controls.slice(0, 1))), /al menos dos puntos/)
    assert.throws(() => checkPlan({ controlPoints: controls, legs: [] }), /tramo/)
    assert.throws(() => checkPlan(straightPlan([controls[0], { latitude: 91, longitude: 0 }])), /fuera de rango/)
  })
  test('válido contra el esquema oficial de GPX 1.1', { skip: canValidate ? false : 'sin xmllint o sin docs/.temp/gpx_xsd/gpx.xsd' }, () => {
    const result = valid(createdTrackGpx(routed(), { name: 'Prueba <1>', description: 'Ida & vuelta', type: 'hiking', time: '2026-12-18T12:00:00.000Z' }))
    assert.equal(result.status, 0, result.stderr)
  })
})

describe('exportar como ruta (paso 5d)', () => {
  const route = () => routeDocument(parseGpxDocument(createdTrackGpx(routed(), { name: 'Trail corto', time: '2026-12-24T10:00:00.000Z' })))
  test('un <rte> con los puntos de control y sus nombres, sin track', () => {
    const document = route()
    assert.equal(document.tracks.length, 0)
    assert.equal(document.routes.length, 1)
    assert.equal(document.routes[0].name, 'Trail corto')
    assert.deepEqual(document.routes[0].points, controls.map(({ latitude, longitude, name }) => ({ latitude, longitude, ...(name ? { name } : {}) })))
    assert.equal(document.metadata.time, '2026-12-24T10:00:00.000Z')
  })
  test('se reabre como ruta en la app', () => {
    const data = parseGpx(writeGpxDocument(route()))
    assert.equal(data.lines.length, 1)
    assert.equal(data.lines[0].length, 3)
    assert.equal(data.info.routes, 1)
  })
  test('un GPX sin plan no se exporta como ruta', () => {
    assert.throws(() => routeDocument(parseGpxDocument('<?xml version="1.0"?><gpx version="1.1" creator="x" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg><trkpt lat="1" lon="1"/><trkpt lat="1.1" lon="1"/></trkseg></trk></gpx>')), /puntos de control/)
  })
  test('el panel cuenta los puntos de control y el nombre lleva _ruta', () => {
    const data = parseGpx(createdTrackGpx(routed()))
    assert.equal(data.info.controlPoints, 3)
    assert.match(describeGpx(data.info, 0).find(row => row.label === 'Contenido').value, /3 puntos de control/)
    assert.equal(gpxExportName('Trail corto.gpx', 'ruta'), 'Trail corto_ruta.gpx')
  })
  test('válido contra el esquema oficial de GPX 1.1', { skip: canValidate ? false : 'sin xmllint o sin docs/.temp/gpx_xsd/gpx.xsd' }, () => {
    const result = valid(writeGpxDocument(route()))
    assert.equal(result.status, 0, result.stderr)
  })
})

describe('editar el plan (paso 6a)', () => {
  test('mover un punto: sus dos tramos vuelven a recta y el enrutado queda pendiente', () => {
    const moved = movePlanPoint(routed(), 1, { latitude: 36.806, longitude: -2.45 })
    assert.deepEqual(moved.controlPoints[1], { latitude: 36.806, longitude: -2.45 })
    assert.deepEqual(moved.legs[0], { mode: 'recta', state: 'ok', points: [] })
    assert.deepEqual(moved.legs[1], { mode: 'enrutado', state: 'pendiente', profile: 'foot-hiking', points: [] })
    assert.equal(controls[1].latitude, 36.805, 'no cambia el plan original')
  })
  test('insertar parte el tramo en dos', () => {
    const inserted = insertPlanPoint(straightPlan(controls), 0, { latitude: 36.802, longitude: -2.458 })
    assert.equal(inserted.controlPoints.length, 4)
    assert.equal(inserted.legs.length, 3)
    assert.deepEqual(inserted.controlPoints[1], { latitude: 36.802, longitude: -2.458 })
    checkPlan(inserted)
  })
  test('borrar un punto une sus tramos; en los extremos quita uno; nunca menos de dos puntos', () => {
    for (const index of [0, 1, 2]) { const removed = removePlanPoint(routed(), index); checkPlan(removed); assert.equal(removed.controlPoints.length, 2) }
    assert.equal(removePlanPoint(routed(), 2).legs[0].mode, 'recta')
    assert.deepEqual(removePlanPoint(routed(), 0).legs[0], routed().legs[1], 'el tramo que queda no se toca')
    assert.throws(() => removePlanPoint(straightPlan(controls.slice(0, 2)), 0), /al menos dos puntos/)
  })
  test('el plan editado se guarda y se lee igual', () => {
    const edited = removePlanPoint(insertPlanPoint(movePlanPoint(routed(), 0, { latitude: 36.799, longitude: -2.461 }), 1, { latitude: 36.806, longitude: -2.453 }), 3)
    assert.deepEqual(readPlan(parseGpxDocument(createdTrackGpx(edited))), edited)
  })
})

describe('invertir el plan (paso 6c)', () => {
  test('puntos de control y tramos al revés, cada tramo con sus puntos invertidos', () => {
    const plan = routed(), reversed = reversePlan(plan)
    assert.deepEqual(reversed.controlPoints, [...plan.controlPoints].reverse())
    assert.deepEqual(reversed.legs.map(leg => leg.mode), [...plan.legs].reverse().map(leg => leg.mode))
    assert.deepEqual(planGeometry(reversed), [...planGeometry(plan)].reverse())
    assert.deepEqual(reversePlan(reversed), plan)
  })
})

describe('recortar, cortar y unir planes (paso 6d)', () => {
  test('recortar antes y después conserva los tramos de lo que queda', () => {
    const plan = routed()
    assert.deepEqual(trimPlan(plan, 1, 'start'), { controlPoints: plan.controlPoints.slice(1), legs: plan.legs.slice(1) })
    assert.deepEqual(trimPlan(plan, 1, 'end'), { controlPoints: plan.controlPoints.slice(0, 2), legs: plan.legs.slice(0, 1) })
    assert.throws(() => trimPlan(plan, 2, 'start'), /al menos dos puntos/)
  })
  test('cortar y volver a unir devuelve el mismo plan', () => {
    const plan = routed()
    assert.deepEqual(joinPlans(trimPlan(plan, 1, 'end'), trimPlan(plan, 1, 'start')), plan)
  })
  test('unir planes separados añade un tramo recto entre ellos', () => {
    const joined = joinPlans(straightPlan(controls.slice(0, 2)), straightPlan([{ latitude: 36.9, longitude: -2.4 }, { latitude: 36.91, longitude: -2.41 }]))
    assert.equal(joined.controlPoints.length, 4)
    assert.deepEqual(joined.legs[1], { mode: 'recta', state: 'ok', points: [] })
  })
  test('withoutPlan quita el plan y readPlan ya no lo encuentra', () => {
    const document = parseGpxDocument(createdTrackGpx(routed()))
    assert.ok(readPlan(document))
    assert.equal(readPlan(withoutPlan(document)), undefined)
  })
})
