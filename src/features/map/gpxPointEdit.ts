import { elevationOrigins, markElevations, mergeOrigins } from './gpxElevationSource'
import type { GpxDocument, GpxWaypoint } from './gpxDocument'

/**
 * Editar los puntos de un GPX importado (paso 6b del planteamiento GPX, 24-12). Cada segmento de track (trkseg) y cada ruta
 * (rte) es un trazo editable. Lo demás del archivo (horas, altitudes, extensiones, waypoints) se conserva tal cual: solo
 * cambia el trazo tocado. Un punto movido conserva su altitud y su hora (corregir altitudes es el paso 8); uno insertado
 * toma altitud y hora interpoladas entre sus vecinos cuando los dos las tienen.
 */
export type GpxPathRef = { kind: 'trk'; track: number; segment: number } | { kind: 'rte'; route: number }
export interface GpxEditPoint { latitude: number; longitude: number }

/** Los trazos editables, en orden: primero los segmentos de cada track y luego las rutas. */
export function gpxPaths(document: GpxDocument): { ref: GpxPathRef; points: GpxWaypoint[] }[] {
  const paths: { ref: GpxPathRef; points: GpxWaypoint[] }[] = []
  document.tracks.forEach((track, trackIndex) => track.segments.forEach((segment, segmentIndex) => {
    if (segment.points.length) paths.push({ ref: { kind: 'trk', track: trackIndex, segment: segmentIndex }, points: segment.points })
  }))
  document.routes.forEach((route, routeIndex) => { if (route.points.length) paths.push({ ref: { kind: 'rte', route: routeIndex }, points: route.points }) })
  return paths
}

function withPath(document: GpxDocument, path: number, change: (points: GpxWaypoint[]) => GpxWaypoint[]): GpxDocument {
  const target = gpxPaths(document)[path]
  if (!target) throw new Error('El trazo no existe.')
  const points = change(target.points), ref = target.ref
  const pointCount = document.pointCount + points.length - target.points.length
  const next: GpxDocument = ref.kind === 'trk'
    ? { ...document, pointCount, tracks: document.tracks.map((track, index) => index !== ref.track ? track
      : { ...track, segments: track.segments.map((segment, segmentIndex) => segmentIndex === ref.segment ? { ...segment, points } : segment) }) }
    : { ...document, pointCount, routes: document.routes.map((route, index) => index === ref.route ? { ...route, points } : route) }
  return next.metadata.bounds ? { ...next, metadata: { ...next.metadata, bounds: gpxBounds(next) } } : next
}

function check(point: GpxEditPoint) {
  if (!Number.isFinite(point.latitude) || !Number.isFinite(point.longitude) || Math.abs(point.latitude) > 90 || Math.abs(point.longitude) > 180) throw new Error('Coordenadas no válidas.')
}

export function moveGpxPoint(document: GpxDocument, path: number, index: number, point: GpxEditPoint): GpxDocument {
  check(point)
  return withPath(document, path, points => {
    if (!points[index]) throw new Error('El punto no existe.')
    return points.map((item, at) => at === index ? { ...item, latitude: point.latitude, longitude: point.longitude } : item)
  })
}

/** Inserta un punto entre `after` y `after + 1`. */
export function insertGpxPoint(document: GpxDocument, path: number, after: number, point: GpxEditPoint): GpxDocument {
  check(point)
  return withPath(document, path, points => {
    const from = points[after], to = points[after + 1]
    if (!from || !to) throw new Error('El tramo no existe.')
    const span = Math.hypot(to.latitude - from.latitude, to.longitude - from.longitude)
    const t = span ? Math.max(0, Math.min(1, Math.hypot(point.latitude - from.latitude, point.longitude - from.longitude) / span)) : 0.5
    const added: GpxWaypoint = { latitude: point.latitude, longitude: point.longitude }
    if (from.elevation !== undefined && to.elevation !== undefined) added.elevation = Math.round((from.elevation + (to.elevation - from.elevation) * t) * 10) / 10
    const start = from.time ? Date.parse(from.time) : NaN, end = to.time ? Date.parse(to.time) : NaN
    if (Number.isFinite(start) && Number.isFinite(end)) added.time = new Date(Math.round(start + (end - start) * t)).toISOString().replace('.000Z', 'Z')
    return [...points.slice(0, after + 1), added, ...points.slice(after + 1)]
  })
}

/** Quita un punto; un trazo nunca se queda con menos de dos. */
export function removeGpxPoint(document: GpxDocument, path: number, index: number): GpxDocument {
  return withPath(document, path, points => {
    if (!points[index]) throw new Error('El punto no existe.')
    if (points.length <= 2) throw new Error('Un trazo necesita al menos dos puntos.')
    return points.filter((_, at) => at !== index)
  })
}

/** Caja de todos los puntos (waypoints, rutas y tracks), para <bounds> cuando el archivo la traía. */
export function gpxBounds(document: GpxDocument) {
  let minLatitude = Infinity, minLongitude = Infinity, maxLatitude = -Infinity, maxLongitude = -Infinity
  const add = (point: GpxWaypoint) => {
    minLatitude = Math.min(minLatitude, point.latitude); maxLatitude = Math.max(maxLatitude, point.latitude)
    minLongitude = Math.min(minLongitude, point.longitude); maxLongitude = Math.max(maxLongitude, point.longitude)
  }
  document.waypoints.forEach(add)
  document.routes.forEach(route => route.points.forEach(add))
  document.tracks.forEach(track => track.segments.forEach(segment => segment.points.forEach(add)))
  return Number.isFinite(minLatitude) ? { minLatitude, minLongitude, maxLatitude, maxLongitude } : undefined
}

/**
 * Invertir el sentido (paso 6c, 24-12): cada track recorre sus segmentos y puntos al revés, y cada ruta sus puntos; el orden de
 * los tracks y las rutas en el archivo no cambia. Las horas se reflejan dentro de cada track (hora nueva = inicio + fin − hora),
 * así siguen creciendo y conservan los intervalos. Si no van en orden (horas inventadas o desordenadas, como en muchas rutas
 * de Wikiloc) o no hay, cada punto se queda con la suya: reflejarlas no tendría sentido.
 */
export function reverseGpxDocument(document: GpxDocument): GpxDocument {
  const mirror = (points: GpxWaypoint[][]) => {
    const times = points.flat().map(point => point.time ? Date.parse(point.time) : NaN).filter(Number.isFinite)
    if (!times.length || times.some((time, index) => index > 0 && time < times[index - 1]!)) return (point: GpxWaypoint) => point
    const sum = times[0]! + times.at(-1)!
    return (point: GpxWaypoint) => {
      const at = point.time ? Date.parse(point.time) : NaN
      return Number.isFinite(at) ? { ...point, time: new Date(sum - at).toISOString().replace('.000Z', 'Z') } : point
    }
  }
  return {
    ...document,
    tracks: document.tracks.map(track => {
      const flip = mirror(track.segments.map(segment => segment.points))
      return { ...track, segments: [...track.segments].reverse().map(segment => ({ ...segment, points: [...segment.points].reverse().map(flip) })) }
    }),
    routes: document.routes.map(route => { const flip = mirror([route.points]); return { ...route, points: [...route.points].reverse().map(flip) } }),
  }
}

/**
 * Recortar (paso 6d, 24-12): quita lo que hay antes (`start`) o después (`end`) del punto en su track: los puntos de su
 * segmento y los segmentos anteriores o posteriores del mismo track. En una ruta, solo sus puntos. Lo demás no cambia.
 */
export function trimGpxDocument(document: GpxDocument, path: number, index: number, side: 'start' | 'end'): GpxDocument {
  const target = gpxPaths(document)[path]
  if (!target) throw new Error('El trazo no existe.')
  if (!target.points[index]) throw new Error('El punto no existe.')
  const cut = (points: GpxWaypoint[]) => side === 'start' ? points.slice(index) : points.slice(0, index + 1)
  if (cut(target.points).length < 2) throw new Error('Un trazo necesita al menos dos puntos.')
  const ref = target.ref
  let next: GpxDocument
  if (ref.kind === 'rte') next = { ...document, routes: document.routes.map((route, at) => at === ref.route ? { ...route, points: cut(route.points) } : route) }
  else next = { ...document, tracks: document.tracks.map((track, at) => {
    if (at !== ref.track) return track
    const segments = track.segments.map((segment, segmentIndex) => segmentIndex === ref.segment ? { ...segment, points: cut(segment.points) } : segment)
    return { ...track, segments: side === 'start' ? segments.slice(ref.segment) : segments.slice(0, ref.segment + 1) }
  }) }
  return recount(document, next)
}

const pathPoints = (value: GpxDocument) => value.waypoints.length + value.routes.reduce((sum, route) => sum + route.points.length, 0)
  + value.tracks.reduce((sum, track) => sum + track.segments.reduce((total, segment) => total + segment.points.length, 0), 0)
/** Ajusta el recuento de puntos y, si el archivo la traía, la caja <bounds>. */
function recount(before: GpxDocument, next: GpxDocument): GpxDocument {
  const counted = { ...next, pointCount: Math.max(0, before.pointCount - pathPoints(before) + pathPoints(next)) }
  return counted.metadata.bounds ? { ...counted, metadata: { ...counted.metadata, bounds: gpxBounds(counted) } } : counted
}

/**
 * Cortar (paso 6d, 24-12; Angie eligió «dos tracks»): devuelve las dos partes. La primera es el archivo hasta el punto
 * (incluido), con todo lo demás que tenía. La segunda empieza en el punto (que queda en las dos, para que sigan unidas) y
 * solo lleva el resto de ese track o esa ruta, más los waypoints. Su nombre acaba en `suffix`.
 */
export function splitGpxDocument(document: GpxDocument, path: number, index: number, suffix: string): [GpxDocument, GpxDocument] {
  const ref = gpxPaths(document)[path]?.ref
  if (!ref) throw new Error('El trazo no existe.')
  const first = trimGpxDocument(document, path, index, 'end'), rest = trimGpxDocument(document, path, index, 'start')
  const track = ref.kind === 'trk' ? rest.tracks[ref.track]! : undefined, route = ref.kind === 'rte' ? rest.routes[ref.route]! : undefined
  const named = <T extends { name?: string }>(item: T): T => item.name ? { ...item, name: item.name + suffix } : item
  const second = recount(document, { ...rest, metadata: named(rest.metadata),
    tracks: track ? [document.metadata.name ? track : named(track)] : [], routes: route ? [document.metadata.name ? route : named(route)] : [] })
  return [first, second]
}

/**
 * Unir (paso 6d, 24-12; Angie eligió «unión continua»): el segundo GPX sigue al final del primero en un solo trazo. Sus
 * puntos (los de sus tracks o, si no tiene, los de sus rutas) se añaden al último segmento del primero (o a su última ruta),
 * y sus waypoints a los del primero (sin repetir los que ya estén). Si el segundo empieza justo donde acaba el primero, ese punto no se repite.
 */
export function joinGpxDocuments(first: GpxDocument, second: GpxDocument): GpxDocument {
  const added = second.tracks.length
    ? second.tracks.flatMap(track => track.segments.flatMap(segment => segment.points))
    : second.routes.flatMap(route => route.points)
  if (!added.length) throw new Error('El segundo GPX no tiene tracks ni rutas que unir.')
  const append = (points: GpxWaypoint[]) => {
    const last = points.at(-1), start = added[0]!
    return [...points, ...(last && last.latitude === start.latitude && last.longitude === start.longitude ? added.slice(1) : added)]
  }
  let next: GpxDocument
  if (first.tracks.length) {
    const lastTrack = first.tracks.length - 1
    next = { ...first, tracks: first.tracks.map((track, at) => {
      if (at !== lastTrack) return track
      const segments = track.segments.length ? track.segments : [{ points: [] }]
      return { ...track, segments: segments.map((segment, segmentIndex) => segmentIndex === segments.length - 1 ? { ...segment, points: append(segment.points) } : segment) }
    }) }
  } else if (first.routes.length) {
    const lastRoute = first.routes.length - 1
    next = { ...first, routes: first.routes.map((route, at) => at === lastRoute ? { ...route, points: append(route.points) } : route) }
  } else throw new Error('El GPX no tiene tracks ni rutas a los que unir.')
  // The same waypoint in both (as after cutting, where both parts keep them) is not repeated.
  const key = (point: GpxWaypoint) => [point.latitude, point.longitude, point.name ?? ''].join('|'), known = new Set(first.waypoints.map(key))
  return markElevations(recount(first, { ...next, waypoints: [...first.waypoints, ...second.waypoints.filter(point => !known.has(key(point)))] }),
    mergeOrigins(elevationOrigins(first), elevationOrigins(second)))
}
