// Short attribution credits, shared by maps, overlays and search. Links open in a new tab, so the app stays open.
const link = (href: string, text: string) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`

/** Separator between credits; a source with several credits joins them with it. */
export const CREDIT_SEPARATOR = ' · '
// Texts required by each licence, nothing more (checked 02-12-2026):
// OpenStreetMap: «OpenStreetMap» linked to its copyright page (OSMF attribution guidelines); it also covers search and Overpass data.
// IGN/SCNE: «[product] CC-BY 4.0 <producer>», producer linked (IGN licence conditions); no edition date in these live services.
// OpenTopoMap: name opentopomap.org and its CC-BY-SA licence. MITECO: cite the source.
export const OSM_CREDIT = link('https://www.openstreetmap.org/copyright', 'OpenStreetMap')
export const IGN_CREDIT = 'CC-BY 4.0 ' + link('https://www.ign.es/', 'ign.es')
export const SCNE_CREDIT = 'CC-BY 4.0 ' + link('https://www.scne.es/', 'scne.es')
export const PNOA_CREDIT = 'PNOA CC-BY 4.0 ' + link('https://www.scne.es/', 'scne.es')
export const MDT05_CREDIT = 'MDT05 CC-BY 4.0 ' + link('https://www.scne.es/', 'scne.es')
export const IGN_BASE_ORTO_CREDIT = 'IGNBaseOrto CC-BY 4.0 ' + link('https://www.ign.es/', 'ign.es')
export const OPENTOPOMAP_CREDIT = link('https://opentopomap.org/', 'opentopomap.org') + ' CC-BY-SA'
export const MITECO_CREDIT = link('https://www.miteco.gob.es/', 'MITECO')
// Courtesy credits (their sites state no terms; the OpenStreetMap credit is the required one).
export const TRAILS_CREDIT = link('https://waymarkedtrails.org/', 'Waymarked Trails')
export const OPENAEDMAP_CREDIT = link('https://openaedmap.org/', 'OpenAEDMap')
// openrouteservice asks for «© openrouteservice by HeiGIT | Data from OpenStreetMap» (its terms, checked 30-12-2026), on the map or elsewhere, when its
// routes are used. Its «©» is part of the text it asks for; the OpenStreetMap credit is already in the bar.
export const ORS_CREDIT = '© ' + link('https://openrouteservice.org/', 'openrouteservice') + ' by HeiGIT'
// The heights it gives outside Spain ask for their own text (same terms), while a track that has them is on the map.
export const SRTM_CREDIT = '© openelevationservice by HeiGIT | Data by ' + link('https://srtm.csi.cgiar.org/', 'https://srtm.csi.cgiar.org')

export const credits = (...items: string[]) => items.join(CREDIT_SEPARATOR)

// The most important first: OpenStreetMap, the Spanish national producers, OpenTopoMap and the rest.
const RANKS: [RegExp, number][] = [[/OpenStreetMap/, 0], [/\b(ign\.es|scne\.es)/, 1], [/opentopomap\.org/, 2]]
const rank = (credit: string) => RANKS.find(([pattern]) => pattern.test(credit))?.[1] ?? 5

/** One line from the active sources: every credit once, the most important first. */
export function composeAttribution(sources: readonly string[]) {
  const unique = [...new Set(sources.flatMap(source => source.split(CREDIT_SEPARATOR)).map(credit => credit.trim()).filter(Boolean))]
  return unique.map((credit, index) => ({ credit, index })).sort((a, b) => rank(a.credit) - rank(b.credit) || a.index - b.index)
    .map(({ credit }) => credit).join(CREDIT_SEPARATOR)
}
