import proj4 from 'proj4'
import type { Coordinate, CoordinateFormat, FormattedCoordinate, GeographicCoordinate } from './coordinateTypes'
import { UTM_BANDS } from './coordinateTypes'
import penrUrl from './grids/PENR2009.gsb?url'
import balrUrl from './grids/BALR2009.gsb?url'

/** UTM datum: WGS84 (also valid for ETRS89 at map scale) or the old Spanish ED50. */
export type UtmDatum = 'WGS84' | 'ED50'
// ED50 → ETRS89: official IGN NTv2 grids (PENR2009 peninsula, BALR2009 Balearic Islands; CC BY 4.0 ign.es),
// or, outside them or before they load, the EPSG 3-parameter shift (EPSG:1133, a few metres).
const ED50_GRIDS = '+ellps=intl +nadgrids=@PENR2009,@BALR2009'
const DATUMS: Record<UtmDatum, string> = { WGS84: '+datum=WGS84', ED50: '+ellps=intl +towgs84=-87,-98,-121,0,0,0,0' }
let gridsReady = false, gridsLoading: Promise<boolean> | null = null

/** Loads the ED50 grids once (precached for offline use). Resolves false if they could not be read. */
export function loadEd50Grids(): Promise<boolean> {
  gridsLoading ??= Promise.all([penrUrl, balrUrl].map(async url => {
    const response = await fetch(url)
    if (!response.ok) throw new Error(url)
    return response.arrayBuffer()
  })).then(([peninsula, balearic]) => {
    proj4.nadgrid('PENR2009', peninsula!); proj4.nadgrid('BALR2009', balearic!)
    gridsReady = true
    return true
  }).catch(() => { gridsLoading = null; return false })
  return gridsLoading
}

function projection(zone: number, band: string, datum: UtmDatum | 'grids' = 'WGS84') {
  // S is a latitude band, not the southern-hemisphere flag.
  const south = UTM_BANDS.indexOf(band) < UTM_BANDS.indexOf('N')
  return `+proj=utm +zone=${zone}${south ? ' +south' : ''} ${datum === 'grids' ? ED50_GRIDS : DATUMS[datum]} +units=m +no_defs`
}

function inverseUtm(zone: number, band: string, datum: UtmDatum, point: [number, number]) {
  if (datum === 'ED50' && gridsReady) {
    try {
      const result = proj4(projection(zone, band, 'grids'), 'EPSG:4326', point)
      if (result.every(Number.isFinite)) return result
    } catch { /* Outside both grids (e.g. Canary Islands): 3-parameter shift below. */ }
  }
  return proj4(projection(zone, band, datum), 'EPSG:4326', point)
}

export function toGeographic(coordinate: Coordinate, datum: UtmDatum = 'WGS84'): GeographicCoordinate {
  let latitude: number, longitude: number
  if (coordinate.format === 'UTM') {
    const { zone, band, easting, northing } = coordinate
    if (!Number.isInteger(zone) || zone < 1 || zone > 60) throw new Error('Huso UTM: debe estar entre 1 y 60.')
    const index = UTM_BANDS.indexOf(band)
    if (band.length !== 1 || index < 0) throw new Error('Banda UTM: usa C–X, excepto I y O.')
    if (!Number.isFinite(easting) || easting < 100000 || easting > 900000) throw new Error('Este UTM: debe estar entre 100000 y 900000 m.')
    if (!Number.isFinite(northing) || northing < 0 || northing > 10000000) throw new Error('Norte UTM: debe estar entre 0 y 10000000 m.')
    const point = inverseUtm(zone, band, datum, [easting, northing])
    longitude = point[0]!
    latitude = point[1]!
    const lower = -80 + index * 8, upper = band === 'X' ? 84 : lower + 8
    // Millimetre rounding at band edges can shift an inverse by a few nanodegrees.
    if (latitude < lower - 1e-8 || latitude > upper + 1e-8 || (band === 'M' && latitude >= 0)) {
      throw new Error('Banda UTM: no coincide con el Norte introducido.')
    }
    if (Math.abs(Math.abs(longitude) - 180) < 1e-8) longitude = zone <= 30 ? -180 : 180
    if (Math.abs(latitude + 80) < 1e-8) latitude = -80
    if (Math.abs(latitude - 84) < 1e-8) latitude = 84
  } else {
    latitude = coordinate.latitude
    longitude = coordinate.longitude
  }
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) throw new Error('Latitud: debe estar entre -90 y 90.')
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) throw new Error('Longitud: debe estar entre -180 y 180.')
  return { latitude, longitude }
}

function decimal(value: number, places: number) { return String(Number(value.toFixed(places))) }
function angular(value: number, latitude: boolean, format: 'DMS' | 'DMM') {
  const hemisphere = latitude ? (value < 0 ? 'S' : 'N') : (value < 0 ? 'W' : 'E')
  // Round the total first so 59.999… seconds/minutes carry into the next degree.
  const units = format === 'DMS' ? 36000 : 60000
  const total = Math.round(Math.abs(value) * units)
  const degrees = Math.floor(total / units), remainder = total % units
  if (format === 'DMM') return `${degrees}°${(remainder / 1000).toFixed(3).padStart(6, '0')}'${hemisphere}`
  const minutes = Math.floor(remainder / 600), seconds = (remainder % 600) / 10
  return `${degrees}°${String(minutes).padStart(2, '0')}'${seconds.toFixed(1).padStart(4, '0')}"${hemisphere}`
}

export function geographicZone(latitude: number, longitude: number) {
  let zone = Math.min(60, Math.floor((longitude + 180) / 6) + 1)
  // Standard UTM exceptions in Norway and Svalbard.
  if (latitude >= 56 && latitude < 64 && longitude >= 3 && longitude < 12) zone = 32
  if (latitude >= 72 && latitude <= 84 && longitude >= 0 && longitude < 42) {
    zone = longitude < 9 ? 31 : longitude < 21 ? 33 : longitude < 33 ? 35 : 37
  }
  return zone
}

/** MGRS to the metre (the default 5-digit accuracy), spaced for reading: «30TVK 40290 74257». Only between 80° S and 84° N, like UTM. */
export function toMgrs({ latitude, longitude }: GeographicCoordinate): string | null {
  if (latitude < -80 || latitude > 84) return null
  const match = /^(\d{1,2}[A-Z])([A-Z]{2})(\d+)$/.exec(proj4.mgrs.forward([longitude, latitude]))
  if (!match) return null
  const half = match[3]!.length / 2
  return `${match[1]}${match[2]} ${match[3]!.slice(0, half)} ${match[3]!.slice(half)}`
}

const MGRS_INPUT = /^(\d{1,2})\s*([C-HJ-NP-X])\s*([A-HJ-NP-Z]{2})\s*(\d*)(?:\s+(\d+))?$/i
/** Written MGRS («30TVK 40290 74257», spaces optional): the centre of its square and the spaced text; null when it is not one. Throws when it is one but does not add up. */
export function fromMgrs(input: string): { point: GeographicCoordinate; text: string } | null {
  const match = MGRS_INPUT.exec(input.trim())
  if (!match) return null
  const first = match[4]!, second = match[5]
  // A digit missing in one half would move the point by kilometres: it is never shared out between both.
  if (second !== undefined && first.length !== second.length) throw new Error('MGRS: Este y Norte deben tener la misma longitud.')
  const digits = first + (second ?? '')
  if (digits.length % 2) throw new Error('MGRS: falta o sobra una cifra; deben ser un número par.')
  if (digits.length > 10) throw new Error('MGRS: como máximo, 5 cifras de Este y 5 de Norte.')
  const zone = Number(match[1]), band = match[2]!.toUpperCase(), column = match[3]!.toUpperCase()
  if (zone < 1 || zone > 60) throw new Error('MGRS: el huso debe estar entre 1 y 60.')
  const half = digits.length / 2, square = `${match[1]}${band}${column}`
  const wrongSquare = new Error(`MGRS: el cuadrado ${column} no existe en la zona ${zone}${band}.`)
  // Each zone uses one of three sets of column letters; the library reads the others as points outside the zone.
  if (!['STUVWXYZ', 'ABCDEFGH', 'JKLMNPQR'][zone % 3]!.includes(column[0]!)) throw wrongSquare
  let longitude: number, latitude: number
  try { [longitude, latitude] = proj4.mgrs.toPoint(square + digits) as [number, number] } catch { throw wrongSquare }
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) throw wrongSquare
  // The squares on an edge belong to both sides, so a point may lie up to one square (100 km) outside.
  const lower = -80 + UTM_BANDS.indexOf(band) * 8, upper = band === 'X' ? 84 : lower + 8
  if (latitude < lower - 1 || latitude > upper + 1) throw new Error(`MGRS: el cuadrado ${column} no está en la banda ${band}.`)
  return { point: { latitude, longitude }, text: digits ? `${square} ${digits.slice(0, half)} ${digits.slice(half)}` : square }
}

/** UTM ED50 of a point (peninsula and Balearic Islands): IGN grids once loaded, else the 3-parameter shift. */
export function toEd50Utm({ latitude, longitude }: GeographicCoordinate): string | null {
  if (latitude < 34 || latitude > 45 || longitude < -10 || longitude > 5) return null
  const zone = geographicZone(latitude, longitude), band = UTM_BANDS[Math.floor((latitude + 80) / 8)]!
  let point: number[] | null = null
  if (gridsReady) {
    try { point = proj4('EPSG:4326', projection(zone, band, 'grids'), [longitude, latitude]) } catch { point = null }
  }
  if (!point?.every(Number.isFinite)) point = proj4('EPSG:4326', projection(zone, band, 'ED50'), [longitude, latitude])
  return point.every(Number.isFinite) ? `${zone}${band} ${Math.round(point[0]!)} ${Math.round(point[1]!)}` : null
}

export function convertCoordinate(coordinate: Coordinate, format: CoordinateFormat): FormattedCoordinate {
  try {
    const { latitude, longitude } = toGeographic(coordinate)
    let text: string
    if (format === 'DD') text = `${decimal(latitude, 6)}, ${decimal(longitude, 6)}`
    else if (format === 'DMS' || format === 'DMM') text = `${angular(latitude, true, format)} ${angular(longitude, false, format)}`
    else {
      if (latitude < -80 || latitude > 84) throw new Error('UTM solo admite latitudes entre -80° y 84°.')
      const zone = coordinate.format === 'UTM' ? coordinate.zone : geographicZone(latitude, longitude)
      const band = coordinate.format === 'UTM' ? coordinate.band : UTM_BANDS[Math.min(19, Math.floor((latitude + 80) / 8))]!
      const point = coordinate.format === 'UTM' ? [coordinate.easting, coordinate.northing] :
        proj4('EPSG:4326', projection(zone, band), [longitude, latitude])
      if (!point.every(Number.isFinite)) throw new Error('No se pudo convertir la coordenada UTM.')
      // Whole metres: decimals would suggest a precision no field position has.
      text = `${zone}${band} ${Math.round(point[0]!)} ${Math.round(point[1]!)}`
    }
    return { ok: true, format, text }
  } catch (error) {
    return { ok: false, format, error: error instanceof Error ? error.message : 'No se reconoce la coordenada.' }
  }
}
