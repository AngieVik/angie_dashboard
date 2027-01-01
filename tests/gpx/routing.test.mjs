/* global Headers, Response */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openRouteService, readGeoJsonRoute, RoutingError } from '../../src/features/map/routingProvider.ts'

const answer = { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'LineString', coordinates: [[-3.7, 40.4], [-3.71, 40.41], [-3.72, 40.42]] },
  properties: { summary: { distance: 2500.5, duration: 1800 }, way_points: [0, 2] } }] }
const reply = (status, body, headers = {}) => async (url, init) => { reply.last = { url, init }; return new Response(JSON.stringify(body), { status, headers }) }

test('readGeoJsonRoute: puntos, distancia y puntos de paso', () => {
  const route = readGeoJsonRoute(answer)
  assert.deepEqual(route.points[1], { latitude: 40.41, longitude: -3.71 })
  assert.equal(route.distanceMeters, 2500.5)
  assert.deepEqual(route.wayPoints, [0, 2])
  assert.throws(() => readGeoJsonRoute({ features: [] }), RoutingError)
})

test('openRouteService: petición a api.heigit.org con la clave y lon/lat', async () => {
  const route = await openRouteService(' clave ', reply(200, answer, { 'X-Ratelimit-Remaining': '1999' }))
    .route([{ latitude: 40.4, longitude: -3.7 }, { latitude: 40.42, longitude: -3.72 }], 'foot-hiking')
  assert.equal(reply.last.url, 'https://api.heigit.org/openrouteservice/v2/directions/foot-hiking/geojson')
  assert.equal(reply.last.init.headers.Authorization, 'clave')
  assert.deepEqual(JSON.parse(reply.last.init.body).coordinates, [[-3.7, 40.4], [-3.72, 40.42]])
  assert.equal(route.remaining, 1999)
})

test('openRouteService: cada fallo con su motivo', async () => {
  const points = [{ latitude: 40.4, longitude: -3.7 }, { latitude: 40.42, longitude: -3.72 }]
  const reason = async fetcher => { try { await openRouteService('k', fetcher).route(points, 'foot-walking'); return 'ok' } catch (error) { return error.reason } }
  assert.equal(await reason(reply(403, { error: 'Access to this API has been disallowed' })), 'claveInvalida')
  assert.equal(await reason(reply(429, {})), 'cuota')
  assert.equal(await reason(reply(404, { error: { code: 2010 } })), 'sinRuta')
  assert.equal(await reason(reply(500, {})), 'servicio')
  assert.equal(await reason(async () => { throw new TypeError('Failed to fetch') }), 'sinRed')
  assert.equal(await (async () => { try { await openRouteService('', reply(200, answer)).route(points, 'foot-walking') } catch (error) { return error.reason } })(), 'sinClave')
})
test('openRouteService: una conexión colgada, también a mitad de la respuesta, acaba como «sin red»', async () => {
  const hang = signal => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
  const fetchers = [(_, { signal }) => hang(signal), async (_, { signal }) => ({ ok: true, status: 200, headers: new Headers(), json: () => hang(signal) })]
  for (const fetcher of fetchers) await assert.rejects(openRouteService('k', fetcher, 20).route([{ latitude: 40, longitude: -3 }, { latitude: 40.1, longitude: -3 }], 'foot-walking'), { reason: 'sinRed' })
})
