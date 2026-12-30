import { DOMParser } from '@xmldom/xmldom'
import type { Element } from '@xmldom/xmldom'
import type { GpxPoint } from './gpx'
import type { GpxDocument, GpxWaypoint } from './gpxDocument'
import { elevationOrigins, markElevations, mergeOrigins, originsField } from './gpxElevationSource'
import type { ElevationOrigin } from './gpxElevationSource'
import { writeGpxDocument } from './gpxWriter'

/**
 * Plan de un track creado en la app (paso 5 del planteamiento GPX, 18-12): puntos de control unidos por tramos.
 * Un tramo «recta» va directo de un punto al siguiente; uno «enrutado» (paso 7) lleva los puntos que calculó el enrutador.
 * Uno «calcado» (26-12) conserva los puntos del GPX importado del que salió la ruta, hasta que se mueve uno de sus extremos.
 * El archivo es un GPX 1.1 normal: la geometría completa va en <trk> (cualquier aplicación la abre) y el plan en
 * <extensions> del track (decisión E3), con el número de puntos de cada tramo en lugar de repetir sus coordenadas.
 */
export const PLAN_NAMESPACE = 'urn:angie-dashboard:gpx:plan:1'
export interface PlanControlPoint { latitude: number; longitude: number; name?: string; /** Metros; la da el enrutador (paso 7). */ elevation?: number }
export type PlanLegMode = 'recta' | 'enrutado' | 'calcado'
/** «pendiente»: tramo que debía enrutarse y quedó recto (sin cobertura, principio 7). */
export type PlanLegState = 'ok' | 'pendiente' | 'error'
export interface PlanLeg {
  mode: PlanLegMode
  state: PlanLegState
  /** Perfil del enrutador (paso 7), por ejemplo a pie o en bici. */
  profile?: string
  /** Puntos intermedios, sin los dos puntos de control de los extremos. Una recta solo los lleva al corregir sus altitudes (paso 8). */
  points: GpxPoint[]
}
/** Tipo de ruta del enrutador (openrouteservice: recommended, fastest, shortest). */
export type RoutePreference = 'recommended' | 'fastest' | 'shortest'
export const ROUTE_PREFERENCES: readonly { id: RoutePreference; label: string }[] = [
  { id: 'recommended', label: 'Recomendada' }, { id: 'fastest', label: 'Más rápida' }, { id: 'shortest', label: 'Más corta' }]
/** Siempre un tramo menos que puntos de control. Los waypoints van aparte (wpt), con su símbolo. */
export interface TrackPlan { controlPoints: PlanControlPoint[]; legs: PlanLeg[]; preference?: RoutePreference; waypoints?: GpxWaypoint[]; /** De dónde salen sus altitudes corregidas. */ elevations?: readonly ElevationOrigin[] }
/** Datos del track (modal «Datos», 25-12). La hora es solo la de creación del track, nunca una por punto. */
export interface CreatedTrackInfo { name?: string; description?: string; comment?: string; author?: string; type?: string; links?: string[]; /** ISO 8601. */ time?: string }

const MODES = new Set<PlanLegMode>(['recta', 'enrutado', 'calcado']), STATES = new Set<PlanLegState>(['ok', 'pendiente', 'error'])
const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const validPosition = (latitude: number, longitude: number) => Number.isFinite(latitude) && Number.isFinite(longitude)
  && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180

const plainPoint = ({ latitude, longitude, elevation }: PlanControlPoint): GpxPoint => ({ latitude, longitude, ...(elevation !== undefined ? { elevation } : {}) })

/** Un plan en recta con estos puntos. */
export function straightPlan(controlPoints: readonly PlanControlPoint[]): TrackPlan {
  return { controlPoints: controlPoints.map(point => ({ ...point })), legs: controlPoints.slice(1).map(() => ({ mode: 'recta', state: 'ok', points: [] })) }
}

export function checkPlan(plan: TrackPlan) {
  if (plan.controlPoints.length < 2) throw new Error('Un track necesita al menos dos puntos.')
  if (plan.legs.length !== plan.controlPoints.length - 1) throw new Error('El plan no tiene un tramo entre cada dos puntos.')
  for (const point of [...plan.controlPoints, ...plan.legs.flatMap(leg => leg.points)]) {
    if (!validPosition(point.latitude, point.longitude)) throw new Error('El plan tiene un punto fuera de rango.')
  }
}

/** Geometría completa: cada punto de control seguido de los puntos de su tramo. */
export function planGeometry(plan: TrackPlan): GpxPoint[] {
  return plan.controlPoints.flatMap((point, index) => [plainPoint(point), ...(plan.legs[index]?.points ?? []).map(item => ({ ...item }))])
}

export function planFragment(plan: TrackPlan) {
  const controls = plan.controlPoints.map(point => `<control lat="${point.latitude}" lon="${point.longitude}"${point.name ? ` name="${escape(point.name)}"` : ''}/>`)
  const legs = plan.legs.map(leg => `<leg mode="${leg.mode}" state="${leg.state}"${leg.profile ? ` profile="${escape(leg.profile)}"` : ''} points="${leg.points.length}"/>`)
  return `<plan xmlns="${PLAN_NAMESPACE}" version="1"${plan.preference ? ` preference="${plan.preference}"` : ''}>${controls.join('')}${legs.join('')}</plan>`
}

export function planDocument(plan: TrackPlan, info: CreatedTrackInfo = {}): GpxDocument {
  checkPlan(plan)
  const points: GpxWaypoint[] = planGeometry(plan)
  const links = (info.links ?? []).map(href => href.trim()).filter(Boolean).map(href => ({ href }))
  const all = [...points, ...(plan.waypoints ?? [])]
  const bounds = { minLatitude: Infinity, minLongitude: Infinity, maxLatitude: -Infinity, maxLongitude: -Infinity }
  for (const { latitude, longitude } of all) {
    bounds.minLatitude = Math.min(bounds.minLatitude, latitude); bounds.maxLatitude = Math.max(bounds.maxLatitude, latitude)
    bounds.minLongitude = Math.min(bounds.minLongitude, longitude); bounds.maxLongitude = Math.max(bounds.maxLongitude, longitude)
  }
  const described = { ...(info.name ? { name: info.name } : {}), ...(info.comment ? { cmt: info.comment } : {}), ...(info.description ? { desc: info.description } : {}) }
  // Los puntos que pusiste van como ruta (rte) y el camino completo como track (trk), con el plan en sus extensiones (25-12).
  const routePoints: GpxWaypoint[] = plan.controlPoints.map(({ latitude, longitude, elevation, name }) =>
    ({ latitude, longitude, ...(elevation !== undefined ? { elevation } : {}), ...(name ? { name } : {}) }))
  const waypoints = (plan.waypoints ?? []).map(point => ({ ...point }))
  return markElevations({
    version: '1.1',
    metadata: { ...(info.name ? { name: info.name } : {}), ...(info.description ? { desc: info.description } : {}),
      ...(info.author ? { author: { name: info.author } } : {}), ...(links.length ? { links } : {}), ...(info.time ? { time: info.time } : {}), bounds },
    waypoints, routes: [{ ...described, ...(info.type ? { type: info.type } : {}), points: routePoints }], pointCount: points.length + routePoints.length + waypoints.length,
    tracks: [{ ...described, ...(info.type ? { type: info.type } : {}), segments: [{ points }], extra: [planFragment(plan)] }],
  }, plan.elevations ?? [])
}

/** Texto del GPX 1.1 de un track creado. */
export function createdTrackGpx(plan: TrackPlan, info: CreatedTrackInfo = {}) {
  return writeGpxDocument(planDocument(plan, info))
}

function findPlan(fragment: string): Element | undefined {
  if (!fragment.includes(PLAN_NAMESPACE)) return undefined
  try {
    const xml = new DOMParser({ onError: () => { throw new Error('XML no válido') } }).parseFromString(fragment, 'application/xml')
    const found = xml.getElementsByTagNameNS(PLAN_NAMESPACE, 'plan')[0]
    return found ?? undefined
  } catch { return undefined }
}

/**
 * Plan guardado en el primer track, si lo hay y sigue cuadrando con su geometría. Si otra aplicación cambió los puntos,
 * el plan ya no vale y el GPX se trata como un track sin plan (sin error: la geometría manda).
 */
export function readPlan(document: GpxDocument): TrackPlan | undefined {
  const track = document.tracks[0]
  if (!track || track.segments.length !== 1) return undefined
  const element = (track.extra ?? []).map(findPlan).find(Boolean)
  if (!element || element.getAttribute('version') !== '1') return undefined
  const children = Array.from(element.childNodes).filter((child): child is Element => child.nodeType === 1 && child.namespaceURI === PLAN_NAMESPACE)
  const controls = children.filter(child => child.localName === 'control'), legs = children.filter(child => child.localName === 'leg')
  const geometry = track.segments[0]!.points
  if (controls.length < 2 || legs.length !== controls.length - 1) return undefined
  const preference = element.getAttribute('preference')
  const plan: TrackPlan = { controlPoints: [], legs: [], ...(preference === 'recommended' || preference === 'fastest' || preference === 'shortest' ? { preference } : {}),
    ...(document.waypoints.length ? { waypoints: document.waypoints.map(point => ({ ...point })) } : {}),
    ...originsField(elevationOrigins(document)) }
  let index = 0
  const same = (a: GpxPoint | undefined, b: PlanControlPoint) => a !== undefined && Math.abs(a.latitude - b.latitude) < 1e-9 && Math.abs(a.longitude - b.longitude) < 1e-9
  for (let i = 0; i < controls.length; i++) {
    const control = controls[i]!, latitude = Number(control.getAttribute('lat')), longitude = Number(control.getAttribute('lon')), name = control.getAttribute('name')
    if (!validPosition(latitude, longitude)) return undefined
    const elevation = geometry[index]?.elevation
    const point: PlanControlPoint = { latitude, longitude, ...(name ? { name } : {}), ...(elevation !== undefined ? { elevation } : {}) }
    if (!same(geometry[index], point)) return undefined
    plan.controlPoints.push(point); index++
    const leg = legs[i]
    if (!leg) break
    const mode = leg.getAttribute('mode') as PlanLegMode, state = leg.getAttribute('state') as PlanLegState, count = Number(leg.getAttribute('points'))
    const profile = leg.getAttribute('profile')
    if (!MODES.has(mode) || !STATES.has(state) || !Number.isInteger(count) || count < 0) return undefined
    const points = geometry.slice(index, index + count).map(({ latitude, longitude, elevation, time }) =>
      ({ latitude, longitude, ...(elevation !== undefined ? { elevation } : {}), ...(time ? { time } : {}) }))
    if (points.length !== count) return undefined
    plan.legs.push({ mode, state, ...(profile ? { profile } : {}), points }); index += count
  }
  return index === geometry.length ? plan : undefined
}

/**
 * Exportar como ruta (paso 5d): un GPX con un único <rte> cuyos puntos son los de control del plan, con sus nombres.
 * Es lo que un navegador vuelve a calcular a su manera; la geometría enrutada se queda en el track. Conserva metadata y wpt.
 */
export function routeDocument(document: GpxDocument): GpxDocument {
  const plan = readPlan(document)
  if (!plan) throw new Error('Este GPX no tiene puntos de control: solo los tracks creados en la app se exportan como ruta.')
  const name = document.tracks[0]?.name ?? document.metadata.name
  const points: GpxWaypoint[] = plan.controlPoints.map(({ latitude, longitude, name: label }) => ({ latitude, longitude, ...(label ? { name: label } : {}) }))
  return { version: '1.1', ...(document.creator ? { creator: document.creator } : {}), metadata: document.metadata, waypoints: document.waypoints,
    routes: [{ ...(name ? { name } : {}), points }], tracks: [], pointCount: points.length + document.waypoints.length }
}

// Edición del plan (paso 6a, 24-12). Un tramo tocado vuelve a recta; si estaba enrutado queda «pendiente» de enrutar (paso 7).
const touched = (leg: PlanLeg): PlanLeg => leg.mode === 'enrutado' ? { mode: 'enrutado', state: 'pendiente', ...(leg.profile ? { profile: leg.profile } : {}), points: [] } : { mode: 'recta', state: 'ok', points: [] }
const newLeg = (): PlanLeg => ({ mode: 'recta', state: 'ok', points: [] })
/** Al borrar un punto entre dos tramos: dos calcados siguen calcados; si alguno iba enrutado, el nuevo también (pendiente de su ruta); si no, recta. */
const joinedLeg = (before: PlanLeg, middle: PlanControlPoint, after: PlanLeg): PlanLeg => before.mode === 'calcado' && after.mode === 'calcado'
  ? { mode: 'calcado', state: 'ok', points: [...before.points, plainPoint(middle), ...after.points] }
  : before.mode === 'enrutado' ? touched(before) : after.mode === 'enrutado' ? touched(after) : newLeg()

/** Mueve el punto de control `index`: cambian sus dos tramos vecinos. */
export function movePlanPoint(plan: TrackPlan, index: number, point: Pick<PlanControlPoint, 'latitude' | 'longitude'>): TrackPlan {
  if (!plan.controlPoints[index]) throw new Error('El punto no existe.')
  return {
    ...plan,
    controlPoints: plan.controlPoints.map((item, i) => i === index ? { ...(item.name ? { name: item.name } : {}), latitude: point.latitude, longitude: point.longitude } : item),
    legs: plan.legs.map((leg, i) => i === index - 1 || i === index ? touched(leg) : leg),
  }
}

/** Parte un tramo calcado por el sitio de su línea más cercano a `point`: el punto nuevo cae sobre ella y el dibujo no cambia. */
function splitTraced(plan: TrackPlan, leg: number, point: PlanControlPoint): [PlanLeg, PlanControlPoint, PlanLeg] {
  const line = [plan.controlPoints[leg]!, ...plan.legs[leg]!.points, plan.controlPoints[leg + 1]!], scale = Math.cos(point.latitude * Math.PI / 180)
  let after = 0, fraction = 0, best = Infinity
  for (let index = 0; index + 1 < line.length; index++) {
    const a = line[index]!, b = line[index + 1]!
    const dx = (b.longitude - a.longitude) * scale, dy = b.latitude - a.latitude, x = (point.longitude - a.longitude) * scale, y = point.latitude - a.latitude
    const length = dx * dx + dy * dy, t = length ? Math.max(0, Math.min(1, (x * dx + y * dy) / length)) : 0
    const distance = Math.hypot(x - t * dx, y - t * dy)
    if (distance < best) { best = distance; after = index; fraction = t }
  }
  const a = line[after]!, b = line[after + 1]!, between = (from: number, to: number) => from + (to - from) * fraction
  const added: PlanControlPoint = { ...(point.name ? { name: point.name } : {}), latitude: between(a.latitude, b.latitude), longitude: between(a.longitude, b.longitude),
    ...(a.elevation !== undefined && b.elevation !== undefined ? { elevation: Math.round(between(a.elevation, b.elevation) * 100) / 100 } : {}) }
  const traced = (points: PlanControlPoint[]): PlanLeg => ({ mode: 'calcado', state: 'ok', points: points.map(plainPoint) })
  return [traced(line.slice(1, after + 1)), added, traced(line.slice(after + 1, -1))]
}

/** Inserta un punto de control en el tramo `leg` (entre los puntos `leg` y `leg + 1`), que se parte en dos rectas (o en dos calcados, sin cambiar el dibujo). */
export function insertPlanPoint(plan: TrackPlan, leg: number, point: PlanControlPoint): TrackPlan {
  if (!plan.legs[leg]) throw new Error('El tramo no existe.')
  if (plan.legs[leg].mode === 'calcado') {
    const [before, added, after] = splitTraced(plan, leg, point)
    return { ...plan, controlPoints: [...plan.controlPoints.slice(0, leg + 1), added, ...plan.controlPoints.slice(leg + 1)],
      legs: [...plan.legs.slice(0, leg), before, after, ...plan.legs.slice(leg + 1)] }
  }
  return {
    ...plan,
    controlPoints: [...plan.controlPoints.slice(0, leg + 1), { ...point }, ...plan.controlPoints.slice(leg + 1)],
    legs: [...plan.legs.slice(0, leg), touched(plan.legs[leg]!), touched(plan.legs[leg]!), ...plan.legs.slice(leg + 1)],
  }
}

/** Borra el punto de control `index`; sus dos tramos se unen en uno (enrutado si alguno lo era, si no recta). Un track conserva al menos dos puntos. */
export function removePlanPoint(plan: TrackPlan, index: number): TrackPlan {
  if (plan.controlPoints.length <= 2) throw new Error('Un track necesita al menos dos puntos.')
  if (!plan.controlPoints[index]) throw new Error('El punto no existe.')
  const legs = index === 0 ? plan.legs.slice(1) : index === plan.controlPoints.length - 1 ? plan.legs.slice(0, -1)
    : [...plan.legs.slice(0, index - 1), joinedLeg(plan.legs[index - 1]!, plan.controlPoints[index]!, plan.legs[index]!), ...plan.legs.slice(index + 1)]
  return { ...plan, controlPoints: plan.controlPoints.filter((_, i) => i !== index), legs }
}

/** Invertir el sentido (paso 6c, 24-12): los puntos de control y los tramos van al revés; cada tramo conserva su modo y estado. */
export function reversePlan(plan: TrackPlan): TrackPlan {
  const reversed = { ...plan, controlPoints: [...plan.controlPoints].reverse(), legs: [...plan.legs].reverse().map(leg => ({ ...leg, points: [...leg.points].reverse() })) }
  checkPlan(reversed)
  return reversed
}

/** Recortar (paso 6d, 24-12): quita los puntos de control antes (`start`) o después (`end`) de `index`, con sus tramos. */
export function trimPlan(plan: TrackPlan, index: number, side: 'start' | 'end'): TrackPlan {
  const trimmed = side === 'start'
    ? { ...plan, controlPoints: plan.controlPoints.slice(index), legs: plan.legs.slice(index) }
    : { ...plan, controlPoints: plan.controlPoints.slice(0, index + 1), legs: plan.legs.slice(0, index) }
  if (index < 0 || index >= plan.controlPoints.length) throw new Error('El punto no existe.')
  checkPlan(trimmed)
  return trimmed
}

/** Unir dos planes (paso 6d): el segundo sigue al primero con un tramo recto entre ellos; si empieza donde acaba el primero, se funden. */
export function joinPlans(first: TrackPlan, second: TrackPlan): TrackPlan {
  const end = first.controlPoints.at(-1)!, start = second.controlPoints[0]!
  const same = end.latitude === start.latitude && end.longitude === start.longitude
  const merged = [...(first.waypoints ?? []), ...(second.waypoints ?? [])]
  const waypoints = { ...(merged.length ? { waypoints: merged } : {}), ...originsField(mergeOrigins(first.elevations, second.elevations)) }
  const joined = same
    ? { ...first, ...waypoints, controlPoints: [...first.controlPoints, ...second.controlPoints.slice(1)], legs: [...first.legs, ...second.legs] }
    : { ...first, ...waypoints, controlPoints: [...first.controlPoints, ...second.controlPoints], legs: [...first.legs, { mode: 'recta' as const, state: 'ok' as const, points: [] }, ...second.legs] }
  checkPlan(joined)
  return joined
}

/** El documento sin el plan de la app (al unir con un GPX importado deja de ser un track con puntos de control). */
export function withoutPlan(document: GpxDocument): GpxDocument {
  return { ...document, tracks: document.tracks.map(track => track.extra?.some(fragment => fragment.includes(PLAN_NAMESPACE))
    ? { ...track, extra: track.extra.filter(fragment => !fragment.includes(PLAN_NAMESPACE)) } : track) }
}
