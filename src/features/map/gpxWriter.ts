import type { GpxDocument, GpxLink, GpxMetadata, GpxRoute, GpxTrack, GpxWaypoint } from './gpxDocument'

/**
 * Escribe un GPX 1.1 válido (esquema oficial de Topografix) a partir del modelo de `gpxDocument.ts` (paso 2, 17-12).
 * Respeta el orden del esquema y reescribe lo no interpretado (`extra`): los campos de GPX 1.1 vuelven a su sitio y el
 * resto (extensiones de terceros, campos de GPX 1.0 sin equivalente) va dentro de <extensions>, que admite cualquier
 * espacio de nombres distinto del de GPX 1.1. Un GPX sin cambios se exporta con su archivo original, no con esto.
 */
export interface GpxWriteOptions {
  /** false: sin la hora de cada punto (rutas planificadas con horas inventadas). Por defecto, true. */
  times?: boolean
  creator?: string
}

const GPX11 = 'http://www.topografix.com/GPX/1/1', GPX10 = 'http://www.topografix.com/GPX/1/0'
// wptType: fields before <name> and after <type>, in schema order.
const POINT_BEFORE_NAME = ['magvar', 'geoidheight'], POINT_AFTER_TYPE = ['fix', 'sat', 'hdop', 'vdop', 'pdop', 'ageofdgpsdata', 'dgpsid']
const POINT_SLOTS = new Set([...POINT_BEFORE_NAME, ...POINT_AFTER_TYPE])
const NONE = new Set<string>()

const escapeText = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escapeAttribute = (text: string) => escapeText(text).replace(/"/g, '&quot;')
const element = (name: string, text: string | number | undefined) => text === undefined || text === '' ? '' : `<${name}>${escapeText(String(text))}</${name}>`

interface Sorted { slots: Map<string, string>; extensions: string[] }
/** Places each kept fragment: a GPX 1.1 field allowed here goes to its slot, everything else into <extensions>. */
function sortExtra(extra: readonly string[] | undefined, slots: ReadonlySet<string>): Sorted {
  const sorted: Sorted = { slots: new Map(), extensions: [] }
  for (const fragment of extra ?? []) {
    const start = /^<([\w.-]+:)?([\w.-]+)([^>]*)>/.exec(fragment)
    if (!start) continue
    const [, prefix, name, attributes] = start
    const namespace = prefix ? undefined : /\sxmlns="([^"]*)"/.exec(attributes ?? '')?.[1]
    const ownNamespace = namespace === GPX11 || namespace === GPX10
    if (ownNamespace && name === 'extensions') {
      if (fragment.endsWith('/>')) continue
      const inner = fragment.slice(start[0].length, fragment.lastIndexOf('</'))
      // Children keep the namespaces they were read with (the reader declares them on each fragment).
      if (inner.trim()) sorted.extensions.push(inner) // verbatim, whitespace included
    } else if (ownNamespace && slots.has(name!)) {
      // Same field in GPX 1.0 and 1.1: it takes the document's default namespace again.
      sorted.slots.set(name!, fragment.replace(` xmlns="${namespace}"`, ''))
    } else if (namespace === GPX11) {
      // A GPX 1.1 element out of place cannot be kept anywhere valid (not even in <extensions>).
      continue
    } else sorted.extensions.push(fragment)
  }
  return sorted
}
const extensions = (sorted: Sorted) => sorted.extensions.length ? `<extensions>${sorted.extensions.join('')}</extensions>` : ''
const links = (list: readonly GpxLink[] | undefined) => (list ?? []).map(link =>
  `<link href="${escapeAttribute(link.href)}">${element('text', link.text)}${element('type', link.type)}</link>`).join('')
const description = (item: { name?: string; cmt?: string; desc?: string; src?: string; links?: GpxLink[] }) =>
  element('name', item.name) + element('cmt', item.cmt) + element('desc', item.desc) + element('src', item.src) + links(item.links)

function point(tag: string, item: GpxWaypoint, options: Required<GpxWriteOptions>) {
  const sorted = sortExtra(item.extra, POINT_SLOTS), slot = (name: string) => sorted.slots.get(name) ?? ''
  return `<${tag} lat="${item.latitude}" lon="${item.longitude}">` + element('ele', item.elevation) + (options.times ? element('time', item.time) : '') +
    POINT_BEFORE_NAME.map(slot).join('') + description(item) + element('sym', item.sym) + element('type', item.type) +
    POINT_AFTER_TYPE.map(slot).join('') + extensions(sorted) + `</${tag}>`
}

function metadata(data: GpxMetadata) {
  const author = data.author && (element('name', data.author.name) +
    (data.author.email ? `<email id="${escapeAttribute(data.author.email.id)}" domain="${escapeAttribute(data.author.email.domain)}"/>` : '') + links(data.author.link ? [data.author.link] : []))
  const copyright = data.copyright && `<copyright author="${escapeAttribute(data.copyright.author)}">${element('year', data.copyright.year)}${element('license', data.copyright.license)}</copyright>`
  const bounds = data.bounds && `<bounds minlat="${data.bounds.minLatitude}" minlon="${data.bounds.minLongitude}" maxlat="${data.bounds.maxLatitude}" maxlon="${data.bounds.maxLongitude}"/>`
  const body = element('name', data.name) + element('desc', data.desc) + (author !== undefined ? `<author>${author}</author>` : '') + (copyright ?? '') +
    links(data.links) + element('time', data.time) + element('keywords', data.keywords) + (bounds ?? '') + extensions(sortExtra(data.extra, NONE))
  return body ? `<metadata>${body}</metadata>` : ''
}

const header = (item: GpxRoute | GpxTrack) => description(item) + element('number', item.number) + element('type', item.type) + extensions(sortExtra(item.extra, NONE))

export function writeGpxDocument(document: GpxDocument, options: GpxWriteOptions = {}): string {
  const settings: Required<GpxWriteOptions> = { times: options.times ?? true, creator: options.creator ?? 'Angie Dashboard' }
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<gpx version="1.1" creator="${escapeAttribute(settings.creator)}" xmlns="${GPX11}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="${GPX11} ${GPX11}/gpx.xsd">`,
    metadata(document.metadata),
    ...document.waypoints.map(item => point('wpt', item, settings)),
    ...document.routes.map(route => `<rte>${header(route)}\n${route.points.map(item => point('rtept', item, settings)).join('\n')}\n</rte>`),
    ...document.tracks.map(track => `<trk>${header(track)}\n${track.segments.map(segment =>
      `<trkseg>\n${segment.points.map(item => point('trkpt', item, settings)).join('\n')}\n${extensions(sortExtra(segment.extra, NONE))}</trkseg>`).join('\n')}\n</trk>`),
    extensions(sortExtra(document.extra, NONE)),
    '</gpx>',
  ]
  return lines.filter(Boolean).join('\n') + '\n'
}
