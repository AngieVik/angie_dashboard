// Muestras GPX pequeñas e inventadas (coordenadas ficticias en Almería), una por caso real visto en la batería del 17-12
// (docs/.temp/gpx_prueba/, que no se sube por ser de terceros). Cada una reproduce el rasgo, no el archivo.
const GPX11 = 'xmlns="http://www.topografix.com/GPX/1/1"'
const pt = (tag, lat, lon, inner = '') => `<${tag} lat="${lat}" lon="${lon}">${inner}</${tag}>`
const gpx = (body, attributes = GPX11) => `<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="pruebas" ${attributes}>${body}</gpx>`

/** Track con altitud y horas reales: dos tramos de ~111 m hacia el norte. */
export const basic = gpx(`<trk><name>Básico</name><trkseg>
  ${pt('trkpt', '36.8000', '-2.4600', '<ele>10</ele><time>2026-03-18T07:00:00Z</time>')}
  ${pt('trkpt', '36.8010', '-2.4600', '<ele>20</ele><time>2026-03-18T07:01:00Z</time>')}
  ${pt('trkpt', '36.8020', '-2.4600', '<ele>15</ele><time>2026-03-18T07:02:00Z</time>')}
</trkseg></trk>`)

/** CompeGPS/TwoNav: BOM, extensiones de track (color Garmin, grosor, TwoNav) y metadata con bounds. */
export const compegps = '\ufeff' + gpx(`<metadata><time>2023-10-21T10:47:45.000Z</time><bounds minlat="36.8" minlon="-2.47" maxlat="36.81" maxlon="-2.46"/></metadata>
<trk><name>Desértica de prueba</name><extensions>
  <line xmlns="http://www.topografix.com/GPX/gpx_style/0/2"><width>4</width></line>
  <gpxx:TrackExtension><gpxx:DisplayColor>Red</gpxx:DisplayColor></gpxx:TrackExtension>
  <twonav:TwoNavExtension><twonav:difficulty>2</twonav:difficulty></twonav:TwoNavExtension>
</extensions><trkseg>
  ${pt('trkpt', '36.8000', '-2.4600', '<ele>19.2</ele><time>2023-10-21T06:00:00.001Z</time>')}
  ${pt('trkpt', '36.8010', '-2.4600', '<ele>20.1</ele>')}
  ${pt('trkpt', '36.8020', '-2.4600', '<ele>21.0</ele><time>2023-10-21T06:00:00.001Z</time>')}
</trkseg></trk>`, `${GPX11} xmlns:gpxx="http://www.garmin.com/xmlschemas/GpxExtensions/v3" xmlns:twonav="http://twonav.com/twonav"`)

/** Strava: recorrido sin horas y avituallamientos con desc, sym y type. */
export const strava = gpx(`<metadata><name>Recorrido bici</name><author><name>Organización</name></author></metadata>
${pt('wpt', '36.8005', '-2.4600', '<name>AID STATION 1</name><desc>km 18</desc><sym>Water Source</sym><type>Water Source</type>')}
<trk><name>Recorrido bici</name><type>cycling</type><trkseg>
  ${pt('trkpt', '36.8000', '-2.4600', '<ele>1.5</ele>')}
  ${pt('trkpt', '36.8010', '-2.4600', '<ele>-0.25</ele>')}
</trkseg></trk>`)

/** Wikiloc: horas con nanosegundos cada 10 s (inventadas al subir), cmt/desc en track y waypoint. */
export const wikilocPlanned = gpx(`${pt('wpt', '36.8010', '-2.4600', '<ele>5</ele><time>2026-09-22T15:31:46.922952192Z</time><name>EH12</name><cmt>Control</cmt><desc>Control</desc>')}
<trk><name>SS2 de prueba - Wikiloc</name><cmt>Etapa</cmt><desc>Etapa</desc><trkseg>
  ${pt('trkpt', '36.8000', '-2.4600', '<ele>2.7</ele><time>2026-09-22T15:31:36.922952192Z</time>')}
  ${pt('trkpt', '36.8010', '-2.4600', '<ele>4.1</ele><time>2026-09-22T15:31:46.926648192Z</time>')}
  ${pt('trkpt', '36.8020', '-2.4600', '<ele>6.3</ele><time>2026-09-22T15:31:56.930344192Z</time>')}
</trkseg></trk>`)

/** Track montado a trozos: la hora retrocede años a mitad de recorrido. */
export const reversedTimes = gpx(`<trk><trkseg>
  ${pt('trkpt', '36.8000', '-2.4600', '<time>2025-09-30T08:43:10Z</time>')}
  ${pt('trkpt', '36.8010', '-2.4600', '<time>2025-09-30T08:43:20Z</time>')}
  ${pt('trkpt', '36.8020', '-2.4600', '<time>2022-06-01T10:00:00Z</time>')}
</trkseg></trk>`)

/** Puntos repetidos seguidos (tramos de 0 m), como en las grabaciones de Wikiloc. */
export const repeatedPoints = gpx(`<trk><trkseg>
  ${pt('trkpt', '36.8000', '-2.4600', '<ele>10</ele>')}
  ${pt('trkpt', '36.8000', '-2.4600', '<ele>10</ele>')}
  ${pt('trkpt', '36.8010', '-2.4600', '<ele>12</ele>')}
  ${pt('trkpt', '36.8010', '-2.4600', '<ele>12</ele>')}
</trkseg></trk>`)

/** Dos tramos (trkseg) y además una ruta planificada (rte). */
export const segmentsAndRoute = gpx(`<rte><name>Plan</name>
  ${pt('rtept', '36.8000', '-2.4700', '<name>Salida</name>')}
  ${pt('rtept', '36.8010', '-2.4700', '<name>Meta</name>')}
</rte>
<trk><name>Grabado</name><trkseg>
  ${pt('trkpt', '36.8000', '-2.4600')}${pt('trkpt', '36.8010', '-2.4600')}
</trkseg><trkseg>
  ${pt('trkpt', '36.8100', '-2.4600')}${pt('trkpt', '36.8110', '-2.4600')}
</trkseg></trk>`)

/** GPX 1.0 (espacio de nombres antiguo). */
export const gpx10 = `<?xml version="1.0"?><gpx version="1.0" creator="pruebas" xmlns="http://www.topografix.com/GPX/1/0"><trk><trkseg>${pt('trkpt', '36.8', '-2.46')}${pt('trkpt', '36.801', '-2.46')}</trkseg></trk></gpx>`

export const invalid = {
  dtd: '<?xml version="1.0"?><!DOCTYPE gpx><gpx version="1.1" ' + GPX11 + '><wpt lat="1" lon="1"/></gpx>',
  coordinates: gpx(pt('wpt', '91', '0')),
  version: gpx(pt('wpt', '1', '1')).replace('version="1.1"', 'version="2.0"'),
  namespace: gpx(pt('wpt', '1', '1'), 'xmlns="http://example.com/otro"'),
  empty: gpx('<metadata><name>Vacío</name></metadata>'),
  notGpx: '<?xml version="1.0"?><kml><Document/></kml>',
  broken: gpx('<trk><trkseg><trkpt lat="1" lon="1"></trkseg></trk>'),
}
