/* global AbortController, Response */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyGpxElevations, applyPlanElevations, elevationsBefore, gpxElevationTargets, lookupElevations, openRouteElevations, planElevationTargets, positionKey } from '../../src/features/map/trackElevation.ts'
import { fetchTerrainElevations, insideTerrainModel } from '../../src/features/map/terrainElevation.ts'
import { createdTrackGpx, joinPlans, movePlanPoint, planGeometry, readPlan, straightPlan } from '../../src/features/map/gpxPlan.ts'
import { parseGpxDocument, toGpxData } from '../../src/features/map/gpxDocument.ts'
import { writeGpxDocument } from '../../src/features/map/gpxWriter.ts'
import { joinGpxDocuments } from '../../src/features/map/gpxPointEdit.ts'
import { routeFromGpx } from '../../src/features/map/gpxToRoute.ts'
import { getGpxProfile } from '../../src/features/map/gpxProfile.ts'
import { getGpxStats } from '../../src/features/map/gpxStats.ts'
import { getGpxSlopes } from '../../src/features/map/gpxSlope.ts'

const signal = () => new AbortController().signal
const height = point => Math.round((point.latitude - 36) * 100000) / 100
const terrain = calls => async points => { calls?.push(points.length); return points.map(height) }
const line = n => Array.from({ length: n }, (_, i) => ({ latitude: 37 + i * 1e-5, longitude: -3 }))

test('tandas de 2000, sin repetir posiciones y con avance', async () => {
  const calls = [], steps = [], points = line(4500)
  const outcome = await lookupElevations([...points, ...points], { terrain: terrain(calls) }, signal(), (done, total) => steps.push([done, total]))
  assert.deepEqual(calls.sort((a, b) => a - b), [500, 2000, 2000])
  assert.equal(outcome.terrain, 4500); assert.equal(outcome.missing, 0)
  assert.deepEqual(steps.at(-1), [4500, 4500])
})

test('una tanda se reintenta una vez; si vuelve a fallar, falla todo', async () => {
  let calls = 0
  const flaky = async points => { if (++calls === 1) throw new Error('x'); return points.map(height) }
  assert.equal((await lookupElevations(line(3), { terrain: flaky }, signal())).terrain, 3)
  await assert.rejects(lookupElevations(line(5000), { terrain: async () => { throw new Error('x') } }, signal()))
})

test('cancelar corta la consulta', async () => {
  const controller = new AbortController()
  await assert.rejects(lookupElevations(line(5000), { terrain: async points => { controller.abort(); return points.map(height) } }, controller.signal))
})

test('fuera del MDT05: no se pregunta al IGN, sí a openrouteservice si hay clave; su fallo no estropea lo demás', async () => {
  const paris = { latitude: 48.85, longitude: 2.35 }, sea = { latitude: 36.3, longitude: -3 }, spain = { latitude: 37, longitude: -3 }
  assert.ok(!insideTerrainModel(paris)); assert.ok(insideTerrainModel({ latitude: 28.27, longitude: -16.64 }))
  const asked = [], ign = async points => { asked.push(...points); return points.map(point => point === sea ? null : 10) }
  const alone = await lookupElevations([paris, sea, spain], { terrain: ign }, signal())
  assert.deepEqual(asked, [sea, spain]); assert.equal(alone.missing, 2)
  const both = await lookupElevations([paris, sea, spain], { terrain: ign, outside: async points => points.map(() => 35) }, signal())
  assert.equal(both.outside, 2); assert.equal(both.missing, 0); assert.equal(both.lookup.get(positionKey(paris)), 35)
  const failed = await lookupElevations([paris, spain], { terrain: ign, outside: async () => { throw new Error('x') } }, signal())
  assert.ok(failed.outsideFailed); assert.equal(failed.missing, 1); assert.equal(failed.terrain, 1)
})

test('getElevation: -9999 es sin dato y un error con estado 200 es un fallo', async t => {
  const answer = body => t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify(body)))
  answer({ values: [[-3, 37, 700.5], [-3, 36.3, -9999]] })
  assert.deepEqual(await fetchTerrainElevations([{ latitude: 37, longitude: -3 }, { latitude: 36.3, longitude: -3 }], signal()), [700.5, null])
  answer({ code: 'InvalidParameterValue', description: 'Error updating job' })
  await assert.rejects(fetchTerrainElevations([{ latitude: 37, longitude: -3 }], signal()))
})

test('openrouteservice: casa por coordenadas aunque quite puntos; sin clave no hay servicio', async () => {
  assert.equal(openRouteElevations(' '), undefined)
  const points = [{ latitude: 48, longitude: 2 }, { latitude: 48.1, longitude: 2 }, { latitude: 48.2, longitude: 2 }]
  const ask = openRouteElevations('k', async () => new Response(JSON.stringify({ geometry: [[2, 48, 30], [2, 48.2, 50]] })))
  assert.deepEqual(await ask(points, signal()), [30, null, 50])
  const geojson = openRouteElevations('k', async () => new Response(JSON.stringify({ geometry: { type: 'LineString', coordinates: [[2, 48, 30], [2, 48.1, 40], [2, 48.2, 50]] } })))
  assert.deepEqual(await geojson(points, signal()), [30, 40, 50])
})

test('plan: la recta se rellena cada 25 m, se guarda y se lee igual; mover un punto la vacía', async () => {
  const plan = { ...straightPlan([{ latitude: 37, longitude: -3 }, { latitude: 37.01, longitude: -3 }]), waypoints: [{ latitude: 37.005, longitude: -3.001, name: 'W1' }] }
  const { lookup } = await lookupElevations(planElevationTargets(plan), { terrain: terrain() }, signal())
  const next = applyPlanElevations(plan, lookup)
  assert.equal(next.controlPoints.length, 2); assert.equal(next.legs[0].points.length, 44)
  assert.ok(planGeometry(next).every(point => Math.abs(point.elevation - height(point)) < .02))
  assert.equal(next.waypoints[0].elevation, height(next.waypoints[0]))
  assert.deepEqual(readPlan(parseGpxDocument(createdTrackGpx(next, { name: 'x' }))), next)
  // Correcting again gives the same result.
  assert.deepEqual(applyPlanElevations(next, lookup), next)
  assert.deepEqual(movePlanPoint(next, 1, { latitude: 37.02, longitude: -3 }).legs[0].points, [])
  assert.deepEqual(applyPlanElevations(plan, new Map()).legs[0].points, [])
})

test('GPX importado: solo cambian las altitudes; sin dato se conserva la suya', () => {
  const source = parseGpxDocument('<gpx version="1.1" creator="Wikiloc" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="37" lon="-3"><name>A</name></wpt><trk><name>T</name><trkseg>'
    + '<trkpt lat="37" lon="-3"><ele>5</ele><time>2026-01-01T10:00:00Z</time></trkpt><trkpt lat="37.1" lon="-3"><ele>7</ele></trkpt></trkseg></trk></gpx>')
  assert.equal(gpxElevationTargets(source).length, 3)
  const next = applyGpxElevations(source, new Map([['37,-3', 100.5]])), points = next.tracks[0].segments[0].points
  assert.deepEqual(points.map(point => point.elevation), [100.5, 7]); assert.equal(next.waypoints[0].elevation, 100.5)
  assert.equal(points[0].time, source.tracks[0].segments[0].points[0].time)
  assert.equal(source.tracks[0].segments[0].points[0].elevation, 5)
  assert.match(writeGpxDocument(next, { creator: 'Wikiloc' }), /<ele>100\.5<\/ele>/)
})

test('origen de las altitudes: la marca se guarda, se lee, se une y cambia al volver a corregir', () => {
  const lookup = new Map(), abroad = { lookup, terrain: 0, outside: 1, missing: 0, outsideFailed: false }, spain = { ...abroad, terrain: 1, outside: 0 }, partial = { ...spain, missing: 1 }
  const plan = straightPlan(line(2)), marked = applyPlanElevations(plan, lookup, abroad), info = document => toGpxData(document).info.elevations
  assert.deepEqual(applyPlanElevations(plan, lookup, spain).elevations, ['mdt05'])
  const saved = parseGpxDocument(createdTrackGpx(marked))
  assert.deepEqual(info(saved), ['srtm']); assert.deepEqual(readPlan(saved).elevations, ['srtm']); assert.deepEqual(routeFromGpx(saved, 50).elevations, ['srtm'])
  assert.deepEqual(joinPlans(applyPlanElevations(plan, lookup, spain), marked).elevations, ['mdt05', 'srtm']); assert.equal(joinPlans(plan, plan).elevations, undefined)
  assert.deepEqual(applyPlanElevations(marked, lookup, partial).elevations, ['mdt05', 'srtm']); assert.deepEqual(applyPlanElevations(marked, lookup, spain).elevations, ['mdt05'])
  const source = parseGpxDocument('<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg><trkpt lat="37" lon="-3"/><trkpt lat="37.1" lon="-3"/></trkseg></trk><extensions><otra xmlns="urn:otra">1</otra></extensions></gpx>')
  const again = parseGpxDocument(writeGpxDocument(applyGpxElevations(source, lookup, { ...abroad, terrain: 1 })))
  assert.equal(info(source), undefined); assert.deepEqual(info(again), ['mdt05', 'srtm']); assert.deepEqual(info(joinGpxDocuments(source, again)), ['mdt05', 'srtm'])
  const next = writeGpxDocument(applyGpxElevations(again, lookup, spain))
  assert.deepEqual(info(parseGpxDocument(next)), ['mdt05']); assert.ok(!next.includes('srtm')); assert.ok(next.includes('urn:otra'))
})

test('pendiente: tramos de 100 m, con puntos sin altitud y tramos cortos', () => {
  const slope = (elevations, step = 1e-4) => {
    const points = elevations.map((ele, i) => `<trkpt lat="${37 + i * step}" lon="-3">${ele === null ? '' : `<ele>${ele}</ele>`}</trkpt>`).join('')
    return getGpxSlopes(getGpxProfile(toGpxData(parseGpxDocument(`<gpx version="1.1" creator="x" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>${points}</trkseg></trk></gpx>`))))
  }
  // 11,12 m between points and 1,112 m of climb: 10 %.
  const climb = slope(Array.from({ length: 40 }, (_, i) => i * 1.112))
  assert.equal(climb.values.length, 40)
  assert.ok(climb.values.every(value => Math.abs(value - 10) < .05)); assert.equal(climb.steepestDescent, undefined)
  // A 5 m spike of noise in one point does not give an impossible slope.
  assert.ok(slope(Array.from({ length: 40 }, (_, i) => i === 20 ? 5 : 0)).steepestClimb <= 5.1)
  const gap = slope([0, 1, 2, 3, null, 3, 2, 1, 0])
  assert.equal(gap.values.length, 9); assert.equal(gap.values[4], undefined)
  assert.ok(gap.steepestClimb > 8 && gap.steepestDescent < -8)
  assert.deepEqual(slope([1, 2]).values, [undefined, undefined])
})

test('puntos muy juntos: los escalones de la malla de 5 m no inflan el desnivel', () => {
  // Flat ground with 1 m steps back and forth, a point every 1,1 m.
  const points = Array.from({ length: 400 }, (_, i) => `<trkpt lat="${37 + i * 1e-5}" lon="-3"/>`).join('')
  const source = parseGpxDocument(`<gpx version="1.1" creator="x" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>${points}</trkseg></trk></gpx>`)
  const lookup = new Map(source.tracks[0].segments[0].points.map((point, i) => [positionKey(point), 100 + Math.floor(i / 4) % 2]))
  assert.ok(getGpxStats(toGpxData(applyGpxElevations(source, lookup))).ascent < 8)
})

test('recuerda cómo estaba el track antes de corregir, hasta el cambio siguiente', async () => {
  const document = parseGpxDocument(createdTrackGpx(straightPlan(line(3)))), plan = readPlan(document)
  const outcome = await lookupElevations(planElevationTargets(plan), { terrain: terrain() }, signal())
  const fixed = applyPlanElevations(plan, outcome.lookup, outcome), fixedGpx = applyGpxElevations(document, outcome.lookup, outcome)
  assert.equal(elevationsBefore(fixed), plan); assert.equal(elevationsBefore(fixedGpx), document)
  assert.equal(elevationsBefore(plan), undefined); assert.equal(elevationsBefore({ ...fixed }), undefined)
})
