import type { GeographicCoordinate } from './coordinateTypes'

/** Municipality and province of a point, with the credit of the source that answered. */
export interface Municipality { text: string; credit: string }

// INE province codes (digits 5–6 of the IGN national code «34 CC PP MMMMM»), official names.
const PROVINCES: Record<string, string> = {
  '01': 'Araba/Álava', '02': 'Albacete', '03': 'Alicante/Alacant', '04': 'Almería', '05': 'Ávila', '06': 'Badajoz', '07': 'Illes Balears',
  '08': 'Barcelona', '09': 'Burgos', '10': 'Cáceres', '11': 'Cádiz', '12': 'Castellón/Castelló', '13': 'Ciudad Real', '14': 'Córdoba',
  '15': 'A Coruña', '16': 'Cuenca', '17': 'Girona', '18': 'Granada', '19': 'Guadalajara', '20': 'Gipuzkoa', '21': 'Huelva', '22': 'Huesca',
  '23': 'Jaén', '24': 'León', '25': 'Lleida', '26': 'La Rioja', '27': 'Lugo', '28': 'Madrid', '29': 'Málaga', '30': 'Murcia', '31': 'Navarra',
  '32': 'Ourense', '33': 'Asturias', '34': 'Palencia', '35': 'Las Palmas', '36': 'Pontevedra', '37': 'Salamanca', '38': 'Santa Cruz de Tenerife',
  '39': 'Cantabria', '40': 'Segovia', '41': 'Sevilla', '42': 'Soria', '43': 'Tarragona', '44': 'Teruel', '45': 'Toledo', '46': 'Valencia/València',
  '47': 'Valladolid', '48': 'Bizkaia', '49': 'Zamora', '50': 'Zaragoza', '51': 'Ceuta', '52': 'Melilla',
}

async function getJson(url: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]), credentials: 'omit',
    referrerPolicy: 'strict-origin-when-cross-origin', headers: { Accept: 'application/json' } })
  if (response.status === 204) return null
  if (!response.ok) throw new Error('Consulta no disponible')
  const text = await response.text()
  return text.trim() ? JSON.parse(text) : null
}

type Ring = [number, number][]
function inRing(ring: Ring, x: number, y: number) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!, [xj, yj] = ring[j]!
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside
  }
  return inside
}
// GeoJSON Polygon or MultiPolygon: inside the outer ring and outside its holes.
function contains(geometry: unknown, x: number, y: number) {
  if (!geometry || typeof geometry !== 'object' || !('type' in geometry) || !('coordinates' in geometry)) return false
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : []
  if (!Array.isArray(polygons)) return false
  return polygons.some(polygon => Array.isArray(polygon) && polygon.length > 0 &&
    inRing(polygon[0] as Ring, x, y) && !polygon.slice(1).some(hole => inRing(hole as Ring, x, y)))
}

// IGN OGC API Features: its bbox filter compares bounding boxes, so the official outlines it returns are checked here.
async function fromIgn({ latitude, longitude }: GeographicCoordinate, signal: AbortSignal): Promise<Municipality | null> {
  const d = 0.00001
  const url = new URL('https://api-features.ign.es/collections/administrativeunit/items')
  url.search = new URLSearchParams({ f: 'json', nationallevelname: 'Municipio', bbox: [longitude - d, latitude - d, longitude + d, latitude + d].join(',') }).toString()
  const data = await getJson(url.href, signal)
  const features = data && typeof data === 'object' && 'features' in data && Array.isArray(data.features) ? data.features as unknown[] : []
  for (const feature of features) {
    if (!feature || typeof feature !== 'object' || !('properties' in feature) || !('geometry' in feature)) continue
    const properties = feature.properties as Record<string, unknown> | null
    const name = typeof properties?.nameunit === 'string' ? properties.nameunit.trim() : ''
    if (!name || !contains(feature.geometry, longitude, latitude)) continue
    const code = typeof properties?.nationalcode === 'string' ? properties.nationalcode : ''
    const province = PROVINCES[code.slice(4, 6)]
    return { text: province ? `${name} · ${province}` : name, credit: 'Unidades administrativas CC-BY 4.0' }
  }
  return null
}

// CartoCiudad (IGN): municipality of the nearest address; only used when the official outlines cannot be read.
async function fromCartoCiudad({ latitude, longitude }: GeographicCoordinate, signal: AbortSignal): Promise<Municipality | null> {
  const url = new URL('https://www.cartociudad.es/geocoder/api/geocoder/reverseGeocode')
  url.search = new URLSearchParams({ lon: String(longitude), lat: String(latitude) }).toString()
  const data = await getJson(url.href, signal)
  if (!data || typeof data !== 'object') return null
  const field = (key: string) => { const value = (data as Record<string, unknown>)[key]; return typeof value === 'string' ? value.trim() : '' }
  const muni = field('muni'), province = field('province')
  return muni ? { text: province ? `${muni} · ${province}` : muni, credit: 'CartoCiudad CC-BY 4.0' } : null
}

/** Municipality containing the point (official IGN outlines); CartoCiudad if that service fails. Null outside Spain. */
export async function lookupMunicipality(point: GeographicCoordinate, signal: AbortSignal): Promise<Municipality | null> {
  try {
    return await fromIgn(point, signal)
  } catch {
    signal.throwIfAborted()
    return fromCartoCiudad(point, signal)
  }
}
