import type { GpxPoint } from './gpx'
import { withTimeout } from './terrainElevation'

/**
 * Enrutado (paso 7 del planteamiento GPX, 25-12): una interfaz común de proveedor (decisión D3) para poder cambiar de motor sin
 * tocar el editor. El primero es openrouteservice con la clave de Angie (Configuración › Mapa).
 * Condiciones comprobadas el 25-12: plan gratuito, 2000 rutas al día y 40 por minuto, 50 puntos por ruta, 6000 km a pie;
 * desde el 25-11-2026 la dirección es api.heigit.org (api.openrouteservice.org dejó de funcionar).
 */
export const ROUTING_PROFILES = [
  { id: 'foot-walking', label: 'Caminar por ciudad' },
  { id: 'foot-hiking', label: 'Senderismo' },
  { id: 'wheelchair', label: 'Silla de ruedas' },
  { id: 'cycling-regular', label: 'Bicicleta urbana' },
  { id: 'cycling-road', label: 'Bicicleta de carretera' },
  { id: 'cycling-mountain', label: 'MTB' },
  { id: 'cycling-electric', label: 'Bicicleta eléctrica' },
  { id: 'driving-car', label: 'Coche' },
  { id: 'driving-hgv', label: 'Vehículo pesado' },
] as const
export type RoutingProfile = typeof ROUTING_PROFILES[number]['id']
export const isRoutingProfile = (value: unknown): value is RoutingProfile => ROUTING_PROFILES.some(item => item.id === value)
/* The credit the service asks for is ORS_CREDIT in mapAttributionText.ts, shown while a routed track is on the map. */
export const ORS_MAX_POINTS = 50

export interface RoutePosition { latitude: number; longitude: number }
export interface RouteResult {
  /** Whole path, both ends included. */
  points: GpxPoint[]
  distanceMeters: number
  durationSeconds: number
  /** Index in `points` of each requested position. */
  wayPoints: number[]
  /** Requests left today, when the service says so. */
  remaining?: number
}
/** Why a route could not be made: what the user can do about it differs. */
export type RoutingFailure = 'sinClave' | 'claveInvalida' | 'cuota' | 'sinRuta' | 'sinRed' | 'servicio'
export class RoutingError extends Error {
  constructor(readonly reason: RoutingFailure, message: string) { super(message); this.name = 'RoutingError' }
}
export interface RoutingProvider {
  /** Milisegundos que hay que esperar para que otra petición quepa en el límite por minuto del servicio. */
  pause?(): number
  route(positions: readonly RoutePosition[], profile: RoutingProfile, signal?: AbortSignal, options?: { preference?: 'recommended' | 'fastest' | 'shortest' }): Promise<RouteResult>
}

/** Límite del servicio: 40 por minuto; se dejan dos de margen. Compartido entre módulos: la cuota es de la clave. */
const ORS_PER_MINUTE = 38, MINUTE = 60_000
const recent: number[] = []
/** Una ruta tarda un par de segundos; una conexión colgada no puede dejar la edición esperando. */
const ROUTE_TIMEOUT_MS = 30_000
const ORS_URL = 'https://api.heigit.org/openrouteservice/v2/directions/'
const MESSAGES: Record<RoutingFailure, string> = {
  sinClave: 'Falta la clave de openrouteservice (Configuración › Mapa).',
  claveInvalida: 'La clave de openrouteservice no es válida.',
  cuota: 'Se ha alcanzado el límite de uso de openrouteservice.',
  sinRuta: 'No hay camino para ese perfil entre esos puntos.',
  sinRed: 'Sin conexión con openrouteservice.',
  servicio: 'openrouteservice no ha podido calcular la ruta.',
}
export const routingMessage = (reason: RoutingFailure) => MESSAGES[reason]

export function openRouteService(key: string, fetcher: typeof fetch = (...args) => fetch(...args), timeout = ROUTE_TIMEOUT_MS): RoutingProvider {
  return {
    pause() {
      const now = Date.now()
      while (recent.length && now - recent[0]! >= MINUTE) recent.shift()
      return recent.length < ORS_PER_MINUTE ? 0 : recent[recent.length - ORS_PER_MINUTE]! + MINUTE - now
    },
    async route(positions, profile, signal, options) {
      if (!key.trim()) throw new RoutingError('sinClave', MESSAGES.sinClave)
      if (positions.length < 2 || positions.length > ORS_MAX_POINTS) throw new RoutingError('servicio', `Una ruta va de 2 a ${ORS_MAX_POINTS} puntos.`)
      recent.push(Date.now())
      let response: Response, body: unknown
      try {
        [response, body] = await withTimeout(signal ?? new AbortController().signal, timeout, async requestSignal => {
          const answer = await fetcher(ORS_URL + profile + '/geojson', {
            method: 'POST', signal: requestSignal,
            headers: { Authorization: key.trim(), 'Content-Type': 'application/json', Accept: 'application/geo+json, application/json' },
            // Con altitud (Angie, 25-12): la del servicio vale de entrada; el MDT05 la corregirá después (paso 8).
            body: JSON.stringify({ coordinates: positions.map(p => [p.longitude, p.latitude]), instructions: false, elevation: true,
              ...(options?.preference ? { preference: options.preference } : {}) }),
          })
          const data: unknown = await answer.json().catch((error: unknown) => { if (requestSignal.aborted) throw error; return null })
          return [answer, data]
        })
      } catch (error) {
        if (signal?.aborted) throw error
        throw new RoutingError('sinRed', MESSAGES.sinRed)
      }
      const remaining = Number(response.headers.get('X-Ratelimit-Remaining') ?? NaN)
      if (!response.ok) {
        const code = Number((body as { error?: { code?: unknown } } | null)?.error?.code)
        const reason: RoutingFailure = response.status === 401 || response.status === 403 ? 'claveInvalida' : response.status === 429 ? 'cuota'
          // 2004 too far, 2009/2010 no route or no road near a point.
          : response.status === 404 || code === 2009 || code === 2010 || code === 2004 ? 'sinRuta' : 'servicio'
        throw new RoutingError(reason, MESSAGES[reason])
      }
      return { ...readGeoJsonRoute(body), ...(Number.isFinite(remaining) ? { remaining } : {}) }
    },
  }
}

/** First route of an openrouteservice GeoJSON answer. */
export function readGeoJsonRoute(body: unknown): Omit<RouteResult, 'remaining'> {
  const feature = (body as { features?: unknown[] } | null)?.features?.[0] as
    { geometry?: { type?: string; coordinates?: unknown }; properties?: { summary?: { distance?: unknown; duration?: unknown }; way_points?: unknown } } | undefined
  const coordinates = feature?.geometry?.type === 'LineString' ? feature.geometry.coordinates : null
  if (!Array.isArray(coordinates) || coordinates.length < 2) throw new RoutingError('servicio', MESSAGES.servicio)
  const points = coordinates.map(item => {
    const [longitude, latitude, elevation] = Array.isArray(item) ? item : []
    if (typeof latitude !== 'number' || typeof longitude !== 'number' || !Number.isFinite(latitude) || !Number.isFinite(longitude)
      || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) throw new RoutingError('servicio', MESSAGES.servicio)
    return { latitude, longitude, ...(typeof elevation === 'number' && Number.isFinite(elevation) ? { elevation } : {}) }
  })
  const summary = feature?.properties?.summary, wayPoints = feature?.properties?.way_points
  return {
    points,
    distanceMeters: typeof summary?.distance === 'number' ? summary.distance : 0,
    durationSeconds: typeof summary?.duration === 'number' ? summary.duration : 0,
    wayPoints: Array.isArray(wayPoints) && wayPoints.every(n => Number.isInteger(n) && n >= 0 && n < points.length) ? wayPoints as number[] : [0, points.length - 1],
  }
}
