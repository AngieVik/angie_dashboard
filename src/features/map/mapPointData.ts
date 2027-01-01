// Respuestas de los servicios de DEA y hospitales, leídas sin Leaflet para poder probarlas.
/** A point of interest drawn as an icon: AEDs and hospitals. `tags` are the OpenStreetMap tags it came with. */
export interface MapPoint { key: string; latitude: number; longitude: number; osmId?: string; tags: Record<string, string> }

type Feature = { geometry?: { type?: string; coordinates?: unknown }; properties?: Record<string, unknown> | null }
type Element = { lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }
// Keeps the text values only, from nested `tags` when the feature has them.
function stringTags(source: unknown): Record<string, string> {
  const object = source && typeof source === 'object' ? source as Record<string, unknown> : {}
  const nested = object.tags && typeof object.tags === 'object' ? object.tags as Record<string, unknown> : object
  return Object.fromEntries(Object.entries(nested).flatMap(([key, value]) =>
    typeof value === 'string' && value.trim() ? [[key, value.trim()]] : typeof value === 'number' ? [[key, String(value)]] : []))
}
const osmNode = (value: unknown) => { const match = /(\d+)$/.exec(String(value ?? '')); return match ? match[1] : undefined }

/** Un servicio puede responder 200 con un error o sin datos: eso no es un país sin hospitales y no sustituye a la copia guardada. */
function collection<T>(data: unknown, key: string): T[] {
  const list = data && typeof data === 'object' ? (data as Record<string, unknown>)[key] : undefined
  if (!Array.isArray(list)) throw new Error('La respuesta no trae la lista de puntos.')
  return list as T[]
}
function usable(points: MapPoint[]) {
  if (!points.length) throw new Error('La respuesta no trae ningún punto.')
  return points
}

/** OpenAEDMap (GeoJSON). */
export function parseAeds(data: unknown): MapPoint[] {
  return usable(collection<Feature & { id?: unknown }>(data, 'features').flatMap((feature, index) => {
    const [longitude, latitude] = Array.isArray(feature.geometry?.coordinates) ? feature.geometry.coordinates as number[] : []
    if (feature.geometry?.type !== 'Point' || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return []
    const properties = feature.properties ?? {}
    const osmId = osmNode(feature.id ?? properties.node_id ?? properties.osm_id ?? properties.id ?? properties['@id'])
    return [{ key: 'aed-' + (osmId ?? index), latitude: latitude!, longitude: longitude!, osmId, tags: stringTags(properties) }]
  }))
}
/** Overpass. Si se queda sin tiempo o memoria a medias, lo dice en `remark`, con la lista vacía o incompleta. */
export function parseHospitals(data: unknown): MapPoint[] {
  const elements = collection<Element & { type?: string; id?: number }>(data, 'elements'), { remark } = data as { remark?: unknown }
  if (typeof remark === 'string' && /error/i.test(remark)) throw new Error(remark)
  return usable(elements.flatMap((item, index) => {
    const latitude = item.lat ?? item.center?.lat, longitude = item.lon ?? item.center?.lon
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return []
    return [{ key: `hospital-${item.type ?? ''}${item.id ?? index}`, latitude: latitude!, longitude: longitude!, tags: stringTags(item) }]
  }))
}
