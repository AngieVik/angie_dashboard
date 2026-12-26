import type { GeographicCoordinate } from '../coordinates/coordinateTypes'

/**
 * Altitud del terreno: servicio getElevation del IGN (MDT05, malla de 5 m), para un punto (Coordenadas) o para todos los de un
 * track (paso 8 del planteamiento GPX). Comprobado el 25-12: admite 2000 puntos por petición (unos 3,5 s); un punto sin datos
 * (mar, otro país) vuelve como -9999, pero uno solo fuera de la malla hace fallar la petición entera.
 */
const ELEVATION_ENDPOINT = 'https://api-processes.idee.es/processes/getElevation/execution'
export const IGN_BATCH = 2000
// Cajas dentro de la malla: Península, Baleares, Ceuta y Melilla; Canarias. Lo de fuera no se pregunta.
const COVERAGE = [{ south: 35.1, north: 43.82, west: -9.4, east: 4.35 }, { south: 27.6, north: 29.45, west: -18.2, east: -13.3 }]
export const insideTerrainModel = ({ latitude, longitude }: GeographicCoordinate) =>
  COVERAGE.some(box => latitude >= box.south && latitude <= box.north && longitude >= box.west && longitude <= box.east)

/** Runs `request` with a signal that also ends after `ms`. */
export async function withTimeout<T>(signal: AbortSignal, ms: number, request: (signal: AbortSignal) => Promise<T>): Promise<T> {
  signal.throwIfAborted()
  const controller = new AbortController()
  const abort = () => controller.abort(signal.reason)
  signal.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(() => controller.abort(new DOMException('Tiempo de espera agotado.', 'TimeoutError')), ms)
  try { return await request(controller.signal) } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', abort)
  }
}

/** Altitud de cada punto, en el mismo orden; null si el modelo no tiene dato ahí. Como mucho `IGN_BATCH` puntos, todos dentro de la malla. */
export async function fetchTerrainElevations(points: readonly GeographicCoordinate[], signal: AbortSignal, timeout = 12000): Promise<(number | null)[]> {
  if (!points.length) return []
  return withTimeout(signal, timeout, async requestSignal => {
    const response = await fetch(ELEVATION_ENDPOINT, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      credentials: 'omit',
      referrerPolicy: 'strict-origin-when-cross-origin',
      signal: requestSignal,
      body: JSON.stringify({ inputs: {
        geom: JSON.stringify({ type: 'FeatureCollection', features: points.map(point => (
          { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [point.longitude, point.latitude] } })) }),
        formato: 'geojson', crs: 4326, withCoord: true, outputFormat: 'array',
      } }),
    })
    signal.throwIfAborted()
    if (!response.ok) throw new Error('Consulta no disponible')
    const data: unknown = await response.json()
    signal.throwIfAborted()
    // Errors arrive with status 200 and no `values`.
    if (typeof data !== 'object' || data === null || !('values' in data) ||
      !Array.isArray(data.values) || data.values.length !== points.length) throw new Error('Consulta no disponible')
    return data.values.map((value: unknown, index) => {
      if (!Array.isArray(value) || value.length !== 3) return null
      const [longitude, latitude, elevation]: unknown[] = value, point = points[index]!
      if (typeof longitude !== 'number' || !(Math.abs(longitude - point.longitude) <= 0.000001) ||
        typeof latitude !== 'number' || !(Math.abs(latitude - point.latitude) <= 0.000001) ||
        typeof elevation !== 'number' || !Number.isFinite(elevation)) return null
      // Discard raster no-data sentinels and values outside terrestrial terrain heights.
      return elevation < -500 || elevation > 9000 ? null : elevation
    })
  })
}

export async function lookupMapElevation(point: GeographicCoordinate, signal: AbortSignal): Promise<number | null> {
  signal.throwIfAborted()
  return insideTerrainModel(point) ? (await fetchTerrainElevations([point], signal))[0]! : null
}
