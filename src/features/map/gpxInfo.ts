import type { GpxDocument } from './gpxDocument'
import { elevationOrigins, originsField } from './gpxElevationSource'
import type { ElevationOrigin } from './gpxElevationSource'
import { readPlan } from './gpxPlan'

/**
 * Datos descriptivos del GPX para el panel (paso 4b del planteamiento GPX, 18-12): tal cual vienen en el archivo.
 * Cómo se enseñan (limpiar el nombre que añade Wikiloc, quitar HTML de la descripción, traducir el tipo) lo decide
 * `describeGpx`, para que el dato original no cambie.
 */
export interface GpxInfo {
  /** <metadata><name> (o <name> de <gpx> en 1.0). */
  name?: string
  /** Nombre del primer track o ruta. */
  trackName?: string
  description?: string
  type?: string
  author?: string
  creator?: string
  tracks: number
  routes: number
  /** Puntos de control, si es un track creado en la app con su plan intacto. */
  controlPoints?: number
  /** Tramos enrutados del plan (paso 7): con alguno, el mapa muestra el crédito de openrouteservice. */
  routedLegs?: number
  /** De dónde salen sus altitudes corregidas: el mapa muestra su crédito. */
  elevations?: readonly ElevationOrigin[]
}

const DESCRIPTION_CHARACTERS = 4000

export function gpxInfoFrom(document: GpxDocument): GpxInfo {
  const first = document.tracks[0] ?? document.routes[0]
  const description = document.metadata.desc ?? document.tracks.find(track => track.desc)?.desc ?? document.routes.find(route => route.desc)?.desc
  const type = document.tracks.find(track => track.type)?.type ?? document.routes.find(route => route.type)?.type
  const plan = readPlan(document)
  return {
    ...(document.metadata.name ? { name: document.metadata.name } : {}),
    ...(first?.name ? { trackName: first.name } : {}),
    ...(description?.trim() ? { description: description.slice(0, DESCRIPTION_CHARACTERS) } : {}),
    ...(type ? { type } : {}),
    ...(document.metadata.author?.name ? { author: document.metadata.author.name } : {}),
    ...(document.creator ? { creator: document.creator } : {}),
    tracks: document.tracks.length, routes: document.routes.length, ...(plan ? { controlPoints: plan.controlPoints.length } : {}),
    ...(plan?.legs.some(leg => leg.mode === 'enrutado') ? { routedLegs: plan.legs.filter(leg => leg.mode === 'enrutado').length } : {}),
    ...originsField(elevationOrigins(document)),
  }
}

export interface GpxDescriptionRow { label: string; value: string; title?: string }

// Activity types used by Strava, Garmin, Komoot and Wikiloc exports (GPX leaves <type> free).
const ACTIVITIES: Record<string, string> = {
  cycling: 'Ciclismo', biking: 'Ciclismo', road_biking: 'Ciclismo de carretera', ride: 'Ciclismo', mountain_biking: 'BTT', mtb: 'BTT',
  running: 'Carrera', run: 'Carrera', trail_running: 'Trail', walking: 'Caminata', walk: 'Caminata', hiking: 'Senderismo', hike: 'Senderismo',
  swimming: 'Natación', swim: 'Natación', open_water_swimming: 'Natación en aguas abiertas', driving: 'Conducción', motorcycling: 'Motociclismo',
}

/** «Wikiloc - Nombre» y «Nombre - Wikiloc»: Wikiloc firma el nombre y corta el del track con «...». */
function cleanName(info: GpxInfo): { value: string; title?: string } | undefined {
  const wikiloc = /wikiloc/i.test(info.creator ?? '')
  const name = wikiloc ? info.name?.replace(/^Wikiloc\s*-\s*/i, '') : info.name
  const trackName = wikiloc ? info.trackName?.replace(/\s*-\s*Wikiloc$/i, '') : info.trackName
  const truncated = (value?: string) => !value || /(\.\.\.|…)$/.test(value)
  const value = (!truncated(name) ? name : !truncated(trackName) ? trackName : name ?? trackName)?.trim()
  if (!value) return undefined
  const original = info.name ?? info.trackName
  return original && original !== value ? { value, title: original } : { value }
}

function creatorLabel(creator: string) {
  if (/^StravaGPX/i.test(creator)) return 'Strava'
  if (/^Wikiloc\b/i.test(creator)) return 'Wikiloc'
  return creator
}

/** Texto plano: el <desc> de algunas aplicaciones trae HTML, que nunca se interpreta. */
export function plainText(value: string) {
  const text = value.replace(/<br\s*\/?>|<\/p>/gi, '\n').replace(/<[^>]*>/g, '')
    .replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (_, entity: string) => ({ nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[entity]!)
  return text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

export function describeGpx(info: GpxInfo | undefined, waypoints: number): GpxDescriptionRow[] {
  if (!info) return []
  const rows: GpxDescriptionRow[] = []
  const name = cleanName(info)
  if (name) rows.push({ label: 'Nombre', ...name })
  if (info.type) rows.push({ label: 'Tipo', value: ACTIVITIES[info.type.toLowerCase()] ?? info.type })
  if (info.author) rows.push({ label: 'Autor', value: info.author })
  if (info.creator) rows.push({ label: 'Origen', value: creatorLabel(info.creator), title: info.creator })
  const parts = [info.tracks && `${info.tracks} ${info.tracks === 1 ? 'track' : 'tracks'}`, !info.controlPoints && info.routes && `${info.routes} ${info.routes === 1 ? 'ruta' : 'rutas'}`,
    waypoints && `${waypoints} ${waypoints === 1 ? 'waypoint' : 'waypoints'}`, info.controlPoints && `${info.controlPoints} puntos de control`,
    info.routedLegs && `${info.routedLegs} ${info.routedLegs === 1 ? 'tramo enrutado' : 'tramos enrutados'}`].filter(Boolean)
  if (parts.length) rows.push({ label: 'Contenido', value: parts.join(' · ') })
  const description = info.description && plainText(info.description)
  if (description) rows.push({ label: 'Descripción', value: description })
  return rows
}
