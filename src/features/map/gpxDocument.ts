import { DOMParser, XMLSerializer } from '@xmldom/xmldom'
import type { Element } from '@xmldom/xmldom'
import type { GpxData, GpxPoint, GpxWaypointView } from './gpx'
import { waypointIcon, waypointText } from './gpxWaypoints'
import { INPUT_BUDGETS, budgetIssue, checkTextBytes, InputBudgetError } from '../../domain/input/inputBudgets'
import { gpxInfoFrom } from './gpxInfo'

/**
 * Modelo completo de un GPX (paso 1 del planteamiento GPX, 17-12). Conserva todo lo que trae el archivo: lo que la app
 * entiende va en campos y el resto (extensiones, hdop, sat, campos de GPX 1.0…) en `extra`, como XML literal y en su
 * orden, para poder reescribirlo al exportar. `toGpxData` saca de aquí la geometría que pinta el mapa.
 */
export interface GpxLink { href: string; text?: string; type?: string }
/** Campos descriptivos comunes de GPX 1.1 (wptType, rteType, trkType). */
interface GpxDescription { name?: string; cmt?: string; desc?: string; src?: string; links?: GpxLink[]; type?: string }
export interface GpxWaypoint extends GpxPoint, GpxDescription { sym?: string; extra?: string[] }
export interface GpxRoute extends GpxDescription { number?: number; points: GpxWaypoint[]; extra?: string[] }
export interface GpxTrackSegment { points: GpxWaypoint[]; extra?: string[] }
export interface GpxTrack extends GpxDescription { number?: number; segments: GpxTrackSegment[]; extra?: string[] }
export interface GpxBounds { minLatitude: number; minLongitude: number; maxLatitude: number; maxLongitude: number }
export interface GpxMetadata {
  name?: string; desc?: string; time?: string; keywords?: string; links?: GpxLink[]; bounds?: GpxBounds
  author?: { name?: string; email?: { id: string; domain: string }; link?: GpxLink }
  copyright?: { author: string; year?: string; license?: string }
  extra?: string[]
}
export interface GpxDocument {
  version: '1.0' | '1.1'
  creator?: string
  metadata: GpxMetadata
  waypoints: GpxWaypoint[]
  /** Rutas planificadas (rte): se distinguen de los tracks grabados o calculados (trk). */
  routes: GpxRoute[]
  tracks: GpxTrack[]
  extra?: string[]
  pointCount: number
}

const NAMESPACES = { '1.0': 'http://www.topografix.com/GPX/1/0', '1.1': 'http://www.topografix.com/GPX/1/1' } as const
const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/
const POINT_FIELDS = new Set(['ele', 'time', 'name', 'cmt', 'desc', 'src', 'link', 'sym', 'type'])
const DESCRIPTION_FIELDS = ['name', 'cmt', 'desc', 'src', 'link', 'number', 'type']
const ROUTE_FIELDS = new Set([...DESCRIPTION_FIELDS, 'rtept'])
const TRACK_FIELDS = new Set([...DESCRIPTION_FIELDS, 'trkseg'])
const SEGMENT_FIELDS = new Set(['trkpt'])
const METADATA_FIELDS = new Set(['name', 'desc', 'author', 'copyright', 'link', 'time', 'keywords', 'bounds'])
// GPX 1.0 has no <metadata>: its descriptive fields hang from <gpx>. Those not modelled here stay in `extra`.
const ROOT_FIELDS = { '1.1': new Set(['metadata', 'wpt', 'rte', 'trk']), '1.0': new Set(['name', 'desc', 'time', 'keywords', 'bounds', 'wpt', 'rte', 'trk']) }

export function parseGpxDocument(text: string, availablePoints: number = INPUT_BUDGETS.gpxPoints): GpxDocument {
  checkTextBytes(text, 'gpx')
  // CompeGPS/TwoNav write a UTF-8 BOM. The worker's TextDecoder drops it, but any other caller may not.
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error('El GPX no puede contener declaraciones DTD ni entidades.')
  // Workers have no native DOMParser. Reject recovery warnings as well as errors:
  // accepting a repaired XML tree would silently change the imported geometry.
  const xml = new DOMParser({ onError: () => { throw new Error('El archivo no es un GPX válido.') } }).parseFromString(text, 'application/xml')
  const root = xml.documentElement
  if (!root || root.localName !== 'gpx') throw new Error('El archivo no es un GPX válido.')
  const declared = root.getAttribute('version')
  if (declared && declared !== '1.0' && declared !== '1.1') throw new Error('Solo se admiten GPX 1.0 y 1.1.')
  if (root.namespaceURI && !Object.values(NAMESPACES).includes(root.namespaceURI as never)) {
    throw new Error('El espacio de nombres del GPX no se reconoce.')
  }
  const version: GpxDocument['version'] = root.namespaceURI === NAMESPACES['1.0'] || (!root.namespaceURI && declared === '1.0') ? '1.0' : '1.1'
  const serializer = new XMLSerializer()
  const own = (element: Element) => element.namespaceURI === root.namespaceURI
  const elements = (parent: Element) => Array.from(parent.childNodes).filter((child): child is Element => child.nodeType === 1)
  const children = (parent: Element, name: string) => elements(parent).filter(child => child.localName === name && own(child))
  const value = (parent: Element, name: string) => children(parent, name)[0]?.textContent?.trim() || undefined
  /** Children the model does not interpret, kept verbatim and in order. */
  function extra(parent: Element, known: ReadonlySet<string>) {
    const kept = elements(parent).filter(child => !own(child) || !known.has(child.localName ?? '')).map(child => serializer.serializeToString(child))
    return kept.length ? { extra: kept } : {}
  }
  function time(parent: Element) {
    const found = value(parent, 'time')
    return found && /^\d{4}-\d{2}-\d{2}T/.test(found) && Number.isFinite(Date.parse(found)) ? found : undefined
  }
  function links(parent: Element): GpxLink[] {
    return children(parent, 'link').flatMap(link => {
      const href = link.getAttribute('href')?.trim()
      if (!href) return []
      const text = value(link, 'text'), type = value(link, 'type')
      return [{ href, ...(text ? { text } : {}), ...(type ? { type } : {}) }]
    })
  }
  function description(element: Element, isPoint = false): GpxDescription & { number?: number } {
    const found: GpxDescription & { number?: number } = {}
    const name = value(element, 'name')
    // Point names are shown as map labels and keep their limit; track and route names are not limited (as before).
    if (isPoint && name && name.length > INPUT_BUDGETS.gpxNameCharacters) throw new InputBudgetError(budgetIssue('gpx.name', INPUT_BUDGETS.gpxNameCharacters, 'caracteres'))
    if (name) found.name = name
    for (const field of ['cmt', 'desc', 'src', 'type'] as const) { const text = value(element, field); if (text) found[field] = text }
    const list = links(element)
    if (list.length) found.links = list
    const number = isPoint ? undefined : value(element, 'number')
    if (number && /^\d+$/.test(number)) found.number = Number(number)
    return found
  }

  let pointCount = 0
  function point(element: Element): GpxWaypoint {
    if (++pointCount > INPUT_BUDGETS.gpxPoints) throw new InputBudgetError(budgetIssue('gpx', INPUT_BUDGETS.gpxPoints, 'puntos'))
    if (pointCount > availablePoints) throw new InputBudgetError(budgetIssue('map.gpx', INPUT_BUDGETS.totalGpxPoints, 'puntos en total'))
    const lat = element.getAttribute('lat'), lon = element.getAttribute('lon')
    const latitude = Number(lat), longitude = Number(lon)
    if (!lat || !lon || !DECIMAL.test(lat.trim()) || !DECIMAL.test(lon.trim()) || !Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
      throw new Error('El GPX contiene un punto con coordenadas inválidas.')
    }
    const described = description(element, true)
    const elevationText = value(element, 'ele')
    const elevation = elevationText && DECIMAL.test(elevationText) ? Number(elevationText) : undefined
    const when = time(element), sym = value(element, 'sym')
    // Same key order as before the model (latitude, longitude, name, elevation, time): GpxData stays identical.
    const { name, ...rest } = described
    return { latitude, longitude, ...(name ? { name } : {}),
      ...(elevation !== undefined && Number.isFinite(elevation) ? { elevation } : {}), ...(when ? { time: when } : {}),
      ...rest, ...(sym ? { sym } : {}), ...extra(element, POINT_FIELDS) }
  }

  // Tracks first, then routes, then waypoints: the point budget is spent in the same order as before.
  const tracks: GpxTrack[] = children(root, 'trk').map(track => ({
    ...description(track),
    segments: children(track, 'trkseg').map(segment => ({ points: children(segment, 'trkpt').map(point), ...extra(segment, SEGMENT_FIELDS) })),
    ...extra(track, TRACK_FIELDS),
  }))
  const routes: GpxRoute[] = children(root, 'rte').map(route => ({ ...description(route), points: children(route, 'rtept').map(point), ...extra(route, ROUTE_FIELDS) }))
  const waypoints = children(root, 'wpt').map(point)
  if (!pointCount) throw new Error('El GPX no contiene recorridos ni puntos.')

  const creator = root.getAttribute('creator')?.trim()
  return { version, ...(creator ? { creator } : {}), metadata: metadata(version === '1.1' ? children(root, 'metadata')[0] : root, version),
    waypoints, routes, tracks, ...extra(root, ROOT_FIELDS[version]), pointCount }

  function metadata(element: Element | undefined, from: GpxDocument['version']): GpxMetadata {
    if (!element) return {}
    const found: GpxMetadata = {}
    const name = value(element, 'name'), desc = value(element, 'desc'), keywords = value(element, 'keywords'), when = time(element)
    if (name) found.name = name
    if (desc) found.desc = desc
    if (when) found.time = when
    if (keywords) found.keywords = keywords
    const bounds = children(element, 'bounds')[0]
    if (bounds) {
      const [minLatitude, minLongitude, maxLatitude, maxLongitude] = ['minlat', 'minlon', 'maxlat', 'maxlon'].map(name => Number(bounds.getAttribute(name)))
      if ([minLatitude, minLongitude, maxLatitude, maxLongitude].every(Number.isFinite)) found.bounds = { minLatitude: minLatitude!, minLongitude: minLongitude!, maxLatitude: maxLatitude!, maxLongitude: maxLongitude! }
    }
    if (from === '1.0') return found // The root's own extras are kept by the caller.
    const list = links(element)
    if (list.length) found.links = list
    const author = children(element, 'author')[0]
    if (author) {
      const authorName = value(author, 'name'), email = children(author, 'email')[0], [link] = links(author)
      found.author = { ...(authorName ? { name: authorName } : {}), ...(link ? { link } : {}),
        ...(email ? { email: { id: email.getAttribute('id') ?? '', domain: email.getAttribute('domain') ?? '' } } : {}) }
    }
    const copyright = children(element, 'copyright')[0]
    if (copyright) {
      const year = value(copyright, 'year'), license = value(copyright, 'license')
      found.copyright = { author: copyright.getAttribute('author') ?? '', ...(year ? { year } : {}), ...(license ? { license } : {}) }
    }
    return { ...found, ...extra(element, METADATA_FIELDS) }
  }
}

/** La geometría que pinta el mapa: cada trkseg y cada rte es una línea; los wpt, puntos sueltos. */
export function toGpxData(document: GpxDocument): GpxData {
  const plain = ({ latitude, longitude, name, elevation, time }: GpxWaypoint): GpxPoint =>
    ({ latitude, longitude, ...(name ? { name } : {}), ...(elevation !== undefined ? { elevation } : {}), ...(time ? { time } : {}) })
  const lines: GpxPoint[][] = []
  // Keep each track segment separate; joining them invents connections.
  for (const track of document.tracks) for (const segment of track.segments) if (segment.points.length) lines.push(segment.points.map(plain))
  const info = gpxInfoFrom(document)
  // A track made in the app keeps its points also as a route (rte); the map draws only the path (trk), not both.
  if (!info.controlPoints) for (const route of document.routes) if (route.points.length) lines.push(route.points.map(plain))
  const waypoints = document.waypoints.map((point): GpxWaypointView => {
    const text = waypointText(point)
    return { ...plain(point), icon: waypointIcon(point), ...(text ? { text } : {}) }
  })
  // Only what is drawn counts (the route of a created track is left out above).
  return { lines, waypoints, pointCount: lines.reduce((sum, line) => sum + line.length, 0) + waypoints.length, info }
}
