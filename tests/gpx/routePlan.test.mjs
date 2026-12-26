import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addPlanRange, applyRoutedLeg, bridgePlanRange, pendingLegs, planRanges, routeBatches, routePendingLegs, setPlanRange } from '../../src/features/map/routePlan.ts'
import { openRouteService, RoutingError } from '../../src/features/map/routingProvider.ts'
import { createdTrackGpx, insertPlanPoint, movePlanPoint, readPlan, removePlanPoint, straightPlan } from '../../src/features/map/gpxPlan.ts'
import { parseGpxDocument } from '../../src/features/map/gpxDocument.ts'

const points = n => Array.from({ length: n }, (_, i) => ({ latitude: 40 + i * .001, longitude: -3 }))
// Fake router: between each pair two invented points with elevation; records the calls.
const fake = (fail = () => null) => {
  const calls = []
  return { calls, async route(positions, profile, _signal, options) {
    calls.push({ count: positions.length, profile, preference: options?.preference })
    const error = fail(calls.length); if (error) throw error
    const out = [{ ...positions[0], elevation: 100 }], way = [0]
    for (let i = 1; i < positions.length; i++) { const p = positions[i]; out.push({ latitude: p.latitude - .0005, longitude: -3.001, elevation: 101 }, { latitude: p.latitude - .0002, longitude: -3.001, elevation: 102 }, { ...p, elevation: 103 }); way.push(out.length - 1) }
    return { points: out, distanceMeters: 1, durationSeconds: 1, wayPoints: way, remaining: 1990 }
  } }
}

test('routeBatches: tandas de 50 que comparten el punto de unión', () => {
  assert.deepEqual(routeBatches(2), [[0, 1]])
  assert.deepEqual(routeBatches(50), [[0, 49]])
  assert.deepEqual(routeBatches(150), [[0, 49], [49, 98], [98, 147], [147, 149]])
  assert.deepEqual(routeBatches(1), [])
})

test('rangos: del 1 al último, comparten el punto de unión; cambiar, añadir y Puente', () => {
  let plan = straightPlan(points(10))
  assert.deepEqual(planRanges(plan), [{ from: 1, to: 10, profile: 'recta' }])
  plan = addPlanRange(plan)
  assert.deepEqual(planRanges(plan), [{ from: 1, to: 5, profile: 'recta' }, { from: 5, to: 10, profile: 'foot-hiking' }])
  plan = setPlanRange(plan, 1, { from: 3, to: 10, profile: 'cycling-mountain' })
  assert.deepEqual(planRanges(plan), [{ from: 1, to: 3, profile: 'recta' }, { from: 3, to: 10, profile: 'cycling-mountain' }])
  // The last range always ends at the last point; the space a range leaves goes to its neighbour.
  plan = setPlanRange(plan, 1, { from: 6, to: 8, profile: 'cycling-mountain' })
  assert.deepEqual(planRanges(plan), [{ from: 1, to: 6, profile: 'recta' }, { from: 6, to: 10, profile: 'cycling-mountain' }])
  plan = bridgePlanRange(plan, 7, 2, 'driving-car')
  assert.deepEqual(planRanges(plan), [{ from: 1, to: 3, profile: 'recta' }, { from: 3, to: 8, profile: 'driving-car' }, { from: 8, to: 10, profile: 'cycling-mountain' }])
  assert.ok(plan.legs.filter(leg => leg.mode === 'enrutado').every(leg => leg.state === 'pendiente'))
})

test('routePendingLegs: 150 puntos en MTB son 4 llamadas unidas en un track, con altitud', async () => {
  let plan = setPlanRange(straightPlan(points(150)), 0, { from: 1, to: 150, profile: 'cycling-mountain' })
  plan = { ...plan, preference: 'shortest' }
  const router = fake()
  const outcome = await routePendingLegs(plan, router)
  assert.deepEqual(router.calls.map(call => call.count), [50, 50, 50, 3])
  assert.equal(router.calls[0].preference, 'shortest')
  const routed = outcome.apply(plan)
  assert.ok(routed.legs.every(leg => leg.state === 'ok' && leg.points.length === 2 && leg.points[0].elevation === 101))
  assert.equal(routed.controlPoints[48].elevation, 103)
  assert.equal(outcome.remaining, 1990)
  assert.deepEqual(pendingLegs(routed), [])
})

test('routePendingLegs: solo los rangos enrutados; un fallo deja ese trozo recto y sin red no se gastan más llamadas', async () => {
  // Ejemplo de Angie: 1–25 coche, 25–40 puntos de ruta, 40–50 a pie.
  let plan = straightPlan(points(50))
  plan = bridgePlanRange(plan, 0, 24, 'driving-car'); plan = bridgePlanRange(plan, 39, 49, 'foot-walking')
  const router = fake(call => call === 1 ? new RoutingError('sinRuta', 'x') : null)
  const outcome = await routePendingLegs(plan, router)
  assert.deepEqual(router.calls.map(call => [call.count, call.profile]), [[25, 'driving-car'], [11, 'foot-walking']])
  assert.deepEqual(outcome.problems, ['Puntos 1–25 sin ruta: no hay camino para ese perfil entre esos puntos.'])
  const routed = outcome.apply(plan)
  assert.equal(routed.legs[0].state, 'pendiente'); assert.equal(routed.legs[45].state, 'ok')
  const offline = fake(() => new RoutingError('sinRed', 'x'))
  const second = await routePendingLegs(plan, offline)
  assert.equal(offline.calls.length, 1)
  assert.equal(second.problems.length, 2)
})

test('editar: mover, insertar o borrar deja los tramos pendientes, sin llamadas; la ruta va a su tramo aunque cambie el índice', () => {
  const routed = (pts = []) => ({ mode: 'enrutado', state: 'ok', profile: 'foot-hiking', points: pts })
  const plan = { controlPoints: points(3), legs: [routed([{ latitude: 40.0005, longitude: -3.01 }]), routed()] }
  const moved = movePlanPoint(plan, 1, { latitude: 40.001, longitude: -2.9 })
  const pending = pendingLegs(moved)
  assert.deepEqual(pending.map(item => item.index), [0, 1])
  const inserted = insertPlanPoint(moved, 0, { latitude: 40.0005, longitude: -2.95 })
  const done = applyRoutedLeg(inserted, pending[1].key, [{ latitude: 40.0015, longitude: -2.95, elevation: 5 }], 1, 2)
  assert.equal(done.legs[2].state, 'ok'); assert.equal(done.controlPoints[3].elevation, 2)
  assert.equal(applyRoutedLeg(done, 'otra', []), done)
  const joined = removePlanPoint(plan, 1)
  assert.deepEqual([joined.legs[0].mode, joined.legs[0].state, joined.legs[0].profile], ['enrutado', 'pendiente', 'foot-hiking'])
})

test('archivo: ruta (rte) con tus puntos, track con el camino, datos, waypoints con símbolo y tipo de ruta', () => {
  const plan = { ...straightPlan(points(3)), preference: 'fastest', waypoints: [{ latitude: 40.0012, longitude: -3.0003, name: 'Avituallamiento', sym: 'Water' }] }
  const text = createdTrackGpx(plan, { name: 'Prueba', description: 'Desc', comment: 'Nota', author: 'Mi UIBoard', type: 'Senderismo', links: ['https://example.org/'], time: '2026-12-25T08:00:00.000Z' })
  const document = parseGpxDocument(text)
  assert.equal(document.routes[0].points.length, 3)
  assert.equal(document.tracks[0].cmt, 'Nota')
  assert.equal(document.metadata.author.name, 'Mi UIBoard')
  assert.equal(document.metadata.links[0].href, 'https://example.org/')
  assert.ok(document.metadata.bounds)
  assert.equal(document.waypoints[0].sym, 'Water')
  assert.ok(document.tracks[0].segments[0].points.every(point => point.time === undefined))
  const back = readPlan(document)
  assert.equal(back.preference, 'fastest'); assert.equal(back.waypoints[0].name, 'Avituallamiento')
})

test('routePendingLegs: espera lo que pide el servicio, avisa del avance y se puede cancelar', async () => {
  const plan = bridgePlanRange(straightPlan(points(120)), 0, 119, 'foot-hiking'), seen = []
  const router = { ...fake(), pause: () => seen.length === 1 ? 20 : 0 }
  const outcome = await routePendingLegs(plan, router, undefined, progress => seen.push(progress))
  assert.equal(outcome.requests, 3)
  assert.deepEqual(seen, [{ done: 0, total: 3 }, { done: 1, total: 3, waiting: 1 }, { done: 1, total: 3 }, { done: 2, total: 3 }])
  const stop = new globalThis.AbortController(), stuck = { ...fake(), pause: () => 60_000 }
  const cancelled = routePendingLegs(plan, stuck, stop.signal)
  stop.abort()
  await assert.rejects(cancelled)
})

test('openrouteservice: 38 peticiones por minuto sin pausa; la siguiente espera', async () => {
  const service = openRouteService('clave', async () => new globalThis.Response(JSON.stringify({ features: [{ geometry: { type: 'LineString', coordinates: [[-3, 40], [-3, 40.1]] }, properties: { way_points: [0, 1] } }] })))
  for (let index = 0; index < 38; index++) { assert.equal(service.pause(), 0); await service.route(points(2), 'foot-hiking') }
  assert.ok(service.pause() > 55_000 && service.pause() <= 60_000)
})
