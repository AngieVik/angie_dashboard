import type { AssetId } from '../../domain/document/types'
import type { GpxDocument, GpxWaypoint } from './gpxDocument'
import { gpxBounds } from './gpxPointEdit'
import type { TrackPlan } from './gpxPlan'

/**
 * Waypoints de un track (paso 9 del planteamiento GPX, 26-12): nombre, descripción e icono. Los iconos son los de los pines de
 * Elementos (elegido por Angie). Se exportan como símbolo de Garmin (`sym`), que otras aplicaciones entienden, y el icono
 * exacto va además en las extensiones, porque Garmin no tiene un símbolo para cada uno.
 */
export const WAYPOINT_NAMESPACE = 'urn:angie-dashboard:gpx:waypoint:1'
export const DEFAULT_WAYPOINT_ICON: WaypointIcon = 'pushpin'
export const WAYPOINT_DESCRIPTION_CHARACTERS = 4000

/** Símbolo de Garmin de cada icono (nombres de gpsbabel.org/htmldoc-1.9.0/GarminIcons.html). El orden es el de la lista de iconos. */
const GARMIN_SYMBOLS = {
  pushpin: 'Pin, Red', hydration: 'Water Source', refreshment: 'Food Source', checkpoint: 'Flag, Blue', start: 'Flag, Green', finish: 'Flag, Red',
  firstAid: 'Medical Facility', aed: 'Medical Facility', warning: 'Danger Area', roadClosure: 'Circle with X', noEntry: 'Restricted Area',
  meetingPoint: 'Information', commandPost: 'Building', communications: 'Radio Beacon', timing: 'Bell', tent: 'Campground', backpack: 'Trail Head',
} as const satisfies Partial<Record<AssetId, string>>
export type WaypointIcon = keyof typeof GARMIN_SYMBOLS
export const WAYPOINT_ICONS = Object.keys(GARMIN_SYMBOLS) as WaypointIcon[]

/**
 * Símbolos de otras aplicaciones que dicen con claridad qué son. Las banderas de color, no: cada cual las usa a su manera y
 * «Flag, Blue» es el símbolo de serie de Garmin.
 */
const KNOWN_SYMBOLS = new Map<string, WaypointIcon>(([
  ['water source', 'hydration'], ['drinking water', 'hydration'], ['water', 'hydration'],
  ['food source', 'refreshment'], ['food', 'refreshment'], ['restaurant', 'refreshment'], ['fast food', 'refreshment'],
  ['medical facility', 'firstAid'], ['first aid', 'firstAid'], ['danger area', 'warning'], ['danger', 'warning'], ['skull and crossbones', 'warning'],
  ['restricted area', 'noEntry'], ['radio beacon', 'communications'], ['campground', 'tent'], ['checkpoint', 'checkpoint'], ['start', 'start'], ['finish', 'finish'],
] as const))

const ICON_FRAGMENT = new RegExp(`<([\\w.-]+:)?icon\\b[^>]*"${WAYPOINT_NAMESPACE}"[^>]*>([^<]*)</\\1?icon>`, 'g')
const isIcon = (id: string | undefined): id is WaypointIcon => id !== undefined && Object.hasOwn(GARMIN_SYMBOLS, id)

/** Icono de un waypoint: el guardado por la app, si su símbolo no ha cambiado después; si no, el de su símbolo; si no se conoce, la chincheta. */
export function waypointIcon(point: Pick<GpxWaypoint, 'sym' | 'extra'>): WaypointIcon {
  for (const fragment of point.extra ?? []) for (const match of fragment.matchAll(ICON_FRAGMENT)) {
    const id = match[2]
    if (isIcon(id) && GARMIN_SYMBOLS[id] === point.sym) return id
  }
  return KNOWN_SYMBOLS.get(point.sym?.toLowerCase() ?? '') ?? DEFAULT_WAYPOINT_ICON
}

/** Cambia el icono; las demás extensiones se conservan. Strava repite el símbolo en `type`: si era igual, cambia con él. */
export function withWaypointIcon(point: GpxWaypoint, icon: WaypointIcon): GpxWaypoint {
  const sym = GARMIN_SYMBOLS[icon]
  const kept = (point.extra ?? []).map(fragment => fragment.replace(ICON_FRAGMENT, '')).filter(fragment => fragment.trim())
  return { ...point, sym, ...(point.type !== undefined && point.type === point.sym ? { type: sym } : {}),
    extra: [...kept, `<icon xmlns="${WAYPOINT_NAMESPACE}">${icon}</icon>`] }
}

/** Texto que se muestra: la descripción o, si no la hay, el comentario. */
export const waypointText = (point: Pick<GpxWaypoint, 'desc' | 'cmt'>) => point.desc ?? point.cmt

/** Cambia la descripción. Wikiloc la repite en el comentario: si eran iguales (o solo había comentario), cambian los dos. */
export function withWaypointText(point: GpxWaypoint, text: string): GpxWaypoint {
  const desc = text.trim(), { desc: before, cmt, ...rest } = point
  const comment = cmt === undefined ? undefined : before === undefined || cmt === before ? desc : cmt
  return { ...rest, ...(comment ? { cmt: comment } : {}), ...(desc ? { desc } : {}) }
}
export function withWaypointName(point: GpxWaypoint, text: string): GpxWaypoint {
  const name = text.trim(), rest = { ...point }
  delete rest.name
  return name ? { ...rest, name } : rest
}

/** Nombre de un waypoint nuevo: el primer W1, W2… que esté libre. */
export function newWaypoint(point: { latitude: number; longitude: number }, waypoints: readonly GpxWaypoint[]): GpxWaypoint {
  const taken = new Set(waypoints.map(item => item.name))
  let number = waypoints.length + 1
  while (taken.has('W' + number)) number++
  return withWaypointIcon({ latitude: point.latitude, longitude: point.longitude, name: 'W' + number }, DEFAULT_WAYPOINT_ICON)
}

/** Al moverlo, la altitud y la hora que tenía ya no son las de ese sitio. */
export const movedWaypoint = (waypoints: readonly GpxWaypoint[], index: number, { latitude, longitude }: { latitude: number; longitude: number }) => waypoints.map((item, at) => {
  if (at !== index) return item
  const next = { ...item, latitude, longitude }
  delete next.elevation; delete next.time
  return next
})

export const planWithWaypoints = (plan: TrackPlan, change: (waypoints: GpxWaypoint[]) => GpxWaypoint[]): TrackPlan => ({ ...plan, waypoints: change(plan.waypoints ?? []) })
export function gpxWithWaypoints(document: GpxDocument, change: (waypoints: GpxWaypoint[]) => GpxWaypoint[]): GpxDocument {
  const waypoints = change(document.waypoints)
  const next = { ...document, waypoints, pointCount: document.pointCount + waypoints.length - document.waypoints.length }
  return next.metadata.bounds ? { ...next, metadata: { ...next.metadata, bounds: gpxBounds(next) } } : next
}
