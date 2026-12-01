// Short attribution credits, shared by maps, overlays and search. Links open in the same window.
const link = (href: string, text: string) => `<a href="${href}" target="_self">${text}</a>`

/** Separator between credits; a source with several credits joins them with it. */
export const CREDIT_SEPARATOR = ' · '
export const OSM_CREDIT = '&copy; ' + link('https://wiki.openstreetmap.org/wiki/Contributors', 'OpenStreetMap contributors')
export const IGN_CREDIT = 'CC BY 4.0 ' + link('https://www.ign.es/', 'IGN')
export const IDEE_CREDIT = 'CC BY 4.0 ' + link('https://www.idee.es/', 'IDEE')
export const SCNE_CREDIT = 'CC BY 4.0 ' + link('https://www.scne.es/', 'SCNE')
export const PNOA_CREDIT = 'PNOA CC BY 4.0 ' + link('https://www.scne.es/', 'scne.es')
export const IGN_BASE_ORTO_CREDIT = 'IGNBaseOrto CC BY 4.0 ' + link('https://www.ign.es/', 'IGN')
export const OPENTOPOMAP_CREDIT = '&copy; ' + link('https://opentopomap.org/', 'OpenTopoMap')
export const MITECO_CREDIT = link('https://www.miteco.gob.es/', 'MITECO')
export const TRAILS_CREDIT = link('https://waymarkedtrails.org/', 'Waymarked Trails')
export const OPENAEDMAP_CREDIT = link('https://openaedmap.org/', 'OpenAEDMap')
export const OVERPASS_CREDIT = 'Overpass'
export const NOMINATIM_CREDIT = 'Búsqueda ' + link('https://nominatim.org/', 'Nominatim')

export const credits = (...items: string[]) => items.join(CREDIT_SEPARATOR)

// The most important first: OpenStreetMap, the Spanish national producers, OpenTopoMap, the rest, and search last.
const RANKS: [RegExp, number][] = [[/OpenStreetMap/, 0], [/\b(IGN|IDEE|SCNE|scne\.es|PNOA)\b/, 1], [/OpenTopoMap/, 2], [/Nominatim/, 9]]
const rank = (credit: string) => RANKS.find(([pattern]) => pattern.test(credit))?.[1] ?? 5

/** One line from the active sources: every credit once, the most important first. */
export function composeAttribution(sources: readonly string[]) {
  const unique = [...new Set(sources.flatMap(source => source.split(CREDIT_SEPARATOR)).map(credit => credit.trim()).filter(Boolean))]
  return unique.map((credit, index) => ({ credit, index })).sort((a, b) => rank(a.credit) - rank(b.credit) || a.index - b.index)
    .map(({ credit }) => credit).join(CREDIT_SEPARATOR)
}
