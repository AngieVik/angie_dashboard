import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseGpxDocument } from '../../src/features/map/gpxDocument.ts'
import { geographicDistance } from '../../src/features/map/gpxMetrics.ts'
import { createdTrackGpx, insertPlanPoint, movePlanPoint, planGeometry, readPlan, removePlanPoint, reversePlan } from '../../src/features/map/gpxPlan.ts'
import { routeFromGpx } from '../../src/features/map/gpxToRoute.ts'
import { bridgePlanRange, pendingLegs, planRanges, routePendingLegs, setPlanRange } from '../../src/features/map/routePlan.ts'
import { applyPlanElevations, planElevationTargets, positionKey } from '../../src/features/map/trackElevation.ts'

// 2 km northwards in a zigzag, a point every 10 m or so, with elevation and time.
const point = (index, tag = 'trkpt') => `<${tag} lat="${36.8 + index * 0.00009}" lon="${-2.45 + (index % 2) * 0.00005}"><ele>${100 + index}</ele><time>2026-12-01T08:00:${String(index % 60).padStart(2, '0')}Z</time></${tag}>`
const gpx = body => parseGpxDocument(`<gpx version="1.1" creator="x" xmlns="http://www.topografix.com/GPX/1/1">${body}</gpx>`)
const range = (from, to) => Array.from({ length: to - from }, (_, index) => point(from + index)).join('')
const single = () => gpx(`<wpt lat="36.8" lon="-2.45"><name>Agua</name><sym>Water</sym></wpt><trk><trkseg>${range(0, 201)}</trkseg></trk>`)
const bare = points => points.map(({ latitude, longitude, elevation }) => ({ latitude, longitude, elevation }))

test('la ruta sale calcada: mismos puntos y altitudes, sin horas', () => {
  const document = single(), plan = routeFromGpx(document, 250), geometry = planGeometry(plan)
  assert.deepEqual(geometry, bare(document.tracks[0].segments[0].points))
  assert.ok(plan.legs.every(leg => leg.mode === 'calcado'))
  assert.equal(plan.waypoints[0].sym, 'Water')
})

test('los puntos van a la distancia pedida', () => {
  const document = single(), meters = document.tracks[0].segments[0].points.reduce((sum, item, index, all) => index ? sum + geographicDistance(all[index - 1], item) : 0, 0)
  const plan = routeFromGpx(document, 250)
  assert.ok(Math.abs(plan.legs.length - meters / 250) <= 1)
  assert.ok(routeFromGpx(document, 50).legs.length > plan.legs.length * 4)
})

test('guardar y volver a abrir conserva la ruta calcada', () => {
  const plan = routeFromGpx(single(), 250)
  assert.deepEqual(readPlan(parseGpxDocument(createdTrackGpx(plan, { name: 'A (ruta)' }))), plan)
})

test('varios trozos se unen con una recta, y sin ella si se tocan', () => {
  const apart = routeFromGpx(gpx(`<trk><trkseg>${range(0, 50)}</trkseg><trkseg>${range(80, 130)}</trkseg></trk>`), 250)
  assert.equal(apart.legs.filter(leg => leg.mode === 'recta').length, 1)
  const touching = routeFromGpx(gpx(`<trk><trkseg>${range(0, 51)}</trkseg><trkseg>${range(50, 100)}</trkseg></trk>`), 250)
  assert.ok(touching.legs.every(leg => leg.mode === 'calcado'))
  assert.equal(planGeometry(touching).length, 100)
})

test('una ruta (rte) conserva sus puntos con nombre; un GPX sin trazos se rechaza', () => {
  const plan = routeFromGpx(gpx(`<rte>${point(0, 'rtept')}${point(1, 'rtept').replace('<time>', '<name>X</name><time>').replace(/<time>.*?<\/time>(<name>X<\/name>)?/, '')}${point(2, 'rtept')}</rte>`.replace('<ele>101</ele>', '<ele>101</ele>')), 250)
  assert.equal(plan.controlPoints[1].name, 'X')
  assert.throws(() => routeFromGpx(gpx('<wpt lat="1" lon="1"/>'), 250))
})

test('añadir y quitar puntos no cambia la línea; mover uno pone rectos sus dos tramos', () => {
  const plan = routeFromGpx(single(), 250), length = line => line.reduce((sum, item, index) => index ? sum + geographicDistance(line[index - 1], item) : 0, 0)
  const total = length(planGeometry(plan)), added = insertPlanPoint(plan, 2, { latitude: 36.8061, longitude: -2.4499 })
  assert.equal(added.controlPoints.length, plan.controlPoints.length + 1)
  assert.ok(Math.abs(length(planGeometry(added)) - total) < 0.01)
  assert.ok(added.controlPoints[3].elevation > 100)
  assert.deepEqual(planGeometry(removePlanPoint(plan, 2)), planGeometry(plan))
  const moved = movePlanPoint(plan, 2, { latitude: 36.81, longitude: -2.44 })
  assert.deepEqual(moved.legs.map(leg => leg.mode).slice(0, 4), ['calcado', 'recta', 'recta', 'calcado'])
  assert.deepEqual(planGeometry(reversePlan(plan)), planGeometry(plan).reverse())
})

test('enrutar un rango suelta su calco y deja el resto', () => {
  const plan = routeFromGpx(single(), 250)
  assert.equal(planRanges(plan).length, 1)
  const routed = setPlanRange(plan, 0, { from: 1, to: plan.controlPoints.length, profile: 'foot-hiking' })
  assert.equal(pendingLegs(routed).length, plan.legs.length)
})

test('corregir altitudes conserva la línea calcada', () => {
  const plan = routeFromGpx(single(), 250), lookup = new Map(planElevationTargets(plan).map(item => [positionKey(item), 500]))
  const corrected = applyPlanElevations(plan, lookup)
  assert.deepEqual(planGeometry(corrected), planGeometry(plan).map(item => ({ ...item, elevation: 500 })))
})

test('Puente y Enrutar en una ruta calcada: solo cambia y solo se pide el trozo elegido', async () => {
  const plan = routeFromGpx(single(), 50), moved = movePlanPoint(plan, 10, { latitude: 36.8049, longitude: -2.449 })
  const asked = [], router = { async route(positions) {
    asked.push(positions.length)
    return { points: positions.map(item => ({ latitude: item.latitude, longitude: item.longitude, elevation: 7 })), distanceMeters: 1, durationSeconds: 1, wayPoints: positions.map((_, index) => index) }
  } }
  // Moving a point on its own asks for nothing.
  assert.equal(pendingLegs(moved).length, 0)
  const bridged = bridgePlanRange(moved, 8, 12, 'foot-hiking'), outcome = await routePendingLegs(bridged, router), routed = outcome.apply(bridged)
  assert.deepEqual(asked, [5])
  assert.deepEqual(routed.legs.slice(8, 12).map(leg => [leg.mode, leg.state]), Array(4).fill(['enrutado', 'ok']))
  assert.deepEqual([...routed.legs.slice(0, 8), ...routed.legs.slice(12)], [...plan.legs.slice(0, 8), ...plan.legs.slice(12)])
  assert.deepEqual([...routed.controlPoints.slice(0, 8), ...routed.controlPoints.slice(13)], [...plan.controlPoints.slice(0, 8), ...plan.controlPoints.slice(13)])
})
