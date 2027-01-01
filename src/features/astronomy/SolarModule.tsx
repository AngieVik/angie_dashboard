import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu'
import { notify } from '@/components/ui/sonner'
import { Select } from '@/components/ui/select'
import { ModuleSizeContext } from '@/layout/ModuleSizeContext'
import { useViewportInteraction } from '@/layout/ViewportContext'
import { DEFAULT_TIME_ZONE, timeZoneOptions, utcOffsetLabel, utcOffsetLabels, zonedDateKey } from '@/platform/timeZones'
import type { CalendarStore } from '../calendar/calendarStore'
import type { GeographicCoordinate } from '../coordinates/coordinateTypes'
import { useCoordinateTimeZone } from '../coordinates/useCoordinateTimeZone'
import { getSettingsStore } from '../settings/settingsStore'
import type { SolarPreferences } from '../settings/solarPreferences'
import { useSettings } from '../settings/useSettings'
import { compassPoint, daylight, formatSolarTime, minutesToSunset, shiftDay, solarDay, sunAltitude, sunOverhead, sunPosition, zonedNoon } from './astronomy'
import { nextSeason } from './seasons'
import type { Season } from './seasons'
import styles from './solar.module.css'

/** Full text, or its short form when the window is narrow (solar.module.css). */
function Name({ full, short }: { full: string; short: string }) {
  return <><span className={styles.full}>{full}</span><span className={styles.short} aria-hidden="true">{short}</span></>
}

const longDate = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })
/** «Hoy, miércoles, 30 dic 2026»; without «Hoy» on any other day. */
function dayTitle(day: string, today: boolean) {
  const parts = longDate.formatToParts(new Date(day))
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === type)?.value ?? ''
  const text = `${part('weekday')}, ${part('day')} ${part('month')} ${part('year')}`
  return today ? `Hoy, ${text}` : text.charAt(0).toUpperCase() + text.slice(1)
}

/** «20 mar». */
const seasonDate = (date: Date, timeZone: string) => date.toLocaleDateString('es-ES', { timeZone, day: 'numeric', month: 'short' }).replace('sept', 'sep')
/** Of something one unit tall, on level ground. */
const shadow = (altitude: number) => (1 / Math.tan(altitude * Math.PI / 180)).toLocaleString('es-ES', { maximumFractionDigits: altitude < 6 ? 0 : 2 })

const degrees = (value: number, digits: number) => value.toLocaleString('es-ES', { minimumFractionDigits: digits, maximumFractionDigits: digits }) + '°'
const clock = (minutes: number | null) => minutes === null ? '—' : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`

async function changeSolar(patch: Partial<SolarPreferences>) {
  if (!await getSettingsStore().updateSolar(patch)) notify('settingsError', { detalle: 'No se pudo guardar el ajuste de Sol y crepúsculos.' })
}

/** One cell per column; '' leaves it empty, and a first one left empty joins the next, for figures wider than a time. `hint`: what the last figure is. */
interface Row { name: string; short: string; cells: readonly string[]; hint?: string }
function Times({ title, short, rows }: { title: string; short: string; rows: readonly Row[] }) {
  return <table className={styles.times}>
    <thead><tr><th scope="colgroup" colSpan={(rows[0]?.cells.length ?? 0) + 1}><Name full={title} short={short} /></th></tr></thead>
    <tbody>{rows.map(row => <tr key={row.name}><th scope="row" title={row.name}><Name full={row.name} short={row.short} /></th>
      {row.cells.map((cell, index) => index === 0 && !cell ? null : <td key={index} colSpan={index === 1 && !row.cells[0] ? 2 : undefined} title={index === row.cells.length - 1 ? row.hint : undefined}>{cell}</td>)}</tr>)}</tbody>
  </table>
}

/**
 * The sun on the day chosen in Calendario, at the point received by the radar or the default location. Rows and their order are Angie's (30-12); names as in the yearbook of the Observatorio Astronómico Nacional (IGN).
 * The UTC offset is written only when it is not the one of the Reloj.
 */
export function SolarModule({ generation, radarActive, radarPoint, calendar }: {
  generation: number; radarActive: boolean; radarPoint: GeographicCoordinate | null; calendar: CalendarStore
}) {
  const { settings, ready, loading, saving, error } = useSettings()
  const { blocked } = useViewportInteraction()
  const { selectedDate: day, today: clockDay } = useSyncExternalStore(calendar.subscribe, calendar.getSnapshot)
  const { hideTwilights, hideLight, hidePosition, hideGolden, hideEquinoctial } = settings.solar
  const [zoneOverride, setZoneOverride] = useState<GeographicCoordinate & { timeZone: string; generation: number } | null>(null)
  const [editingZone, setEditingZone] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    let timer = 0
    // On each change of minute, like the times shown.
    const refresh = () => { clearTimeout(timer); setNow(Date.now()); timer = window.setTimeout(refresh, 60_000 - Date.now() % 60_000) }
    timer = window.setTimeout(refresh, 60_000 - Date.now() % 60_000)
    document.addEventListener('visibilitychange', refresh)
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', refresh) }
  }, [])
  // Showing or hiding a table: the window gains or loses its rows, all of the same height at any zoom.
  const base = useRef<HTMLElement>(null), shownRows = useRef<number | null>(null)
  const requestSpace = useContext(ModuleSizeContext)
  useLayoutEffect(() => {
    const node = base.current
    if (!ready || !node) return
    const rows = node.querySelectorAll('tr').length, previous = shownRows.current
    shownRows.current = rows
    if (previous === null || rows === previous) return
    const change = (rows - previous) * (node.firstElementChild as HTMLElement).offsetHeight
    // New rows first take the free height there was under the others.
    const missing = node.scrollHeight - node.clientHeight
    requestSpace({ contentDelta: { width: 0, height: change > 0 ? Math.min(change, missing) : change } })
  }, [hideTwilights, hideLight, hidePosition, hideGolden, hideEquinoctial, ready, requestSpace])

  const receiving = radarActive && radarPoint !== null
  const point = receiving ? radarPoint : ready ? settings.location : null
  const latitude = point?.latitude, longitude = point?.longitude
  const automaticZone = useCoordinateTimeZone(receiving ? radarPoint : null)
  const manualZone = receiving && zoneOverride?.generation === generation && zoneOverride.latitude === latitude && zoneOverride.longitude === longitude ? zoneOverride.timeZone : null
  const clockZone = settings.location?.timeZone ?? DEFAULT_TIME_ZONE
  const timeZone = receiving ? manualZone ?? automaticZone.timeZone : clockZone
  const zoneFailed = Boolean(automaticZone.error && !manualZone)
  const zoneEditorVisible = receiving && (editingZone || zoneFailed)
  const zoneOptions = useMemo(() => [{ value: 'auto', label: 'Automática' }, ...timeZoneOptions(timeZone ?? undefined)], [timeZone])
  const offset = useMemo(() => {
    if (!timeZone) return null
    const label = utcOffsetLabel(zonedNoon(day, timeZone), timeZone)
    return label === utcOffsetLabel(zonedNoon(day, clockZone), clockZone) ? null : label
  }, [day, timeZone, clockZone])
  const place = useMemo(() => timeZone && latitude !== undefined && longitude !== undefined ? { point: { latitude, longitude }, timeZone } : null, [latitude, longitude, timeZone])
  const { sun, next } = useMemo(() => {
    const following = shiftDay(day, 1)
    return { sun: place && solarDay(day, place.point, place.timeZone), next: place && following ? solarDay(following, place.point, place.timeZone) : null }
  }, [day, place])
  // Always from now, whatever the day on screen.
  const toSunset = useMemo(() => place && minutesToSunset(now, place.point, place.timeZone), [now, place])
  const today = day === (!timeZone || timeZone === clockZone ? clockDay : zonedDateKey(now, timeZone))
  const coordinates = point ? `${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}` : '—'
  const failed = zoneFailed || Boolean(error) || (ready && !point)
  const source = receiving ? 'Ubicación seleccionada' : point ? 'Ubicación configurada' : ready ? 'Sin ubicación' : error ? 'Configuración no disponible' : 'Cargando ubicación…'
  const zoneNote = place ? offset && (utcOffsetLabels(offset).at(-2) ?? offset) : point ? automaticZone.loading ? 'Buscando zona…' : 'Sin zona' : null

  const events = sun?.events
  const at = (date: Date | null | undefined, own = true) => date && timeZone ? formatSolarTime(date, timeZone, own ? day : undefined, settings.formats.time).replace(/^0/, '') : '—'
  const azimuth = (date: Date | null | undefined) => date && place ? degrees(sunPosition(date, place.point).azimuth, 1) : '—'
  const noon = sun?.solarNoon
  // Halfway between the two culminations around the night.
  const midnight = noon && next ? new Date((Number(noon) + Number(next.solarNoon)) / 2) : null
  const twilight = (name: string, short: string, from: Date | null | undefined, to?: Date | null) => ({ name, short, cells: [at(from), to === undefined ? '' : at(to)] })
  const twilights: readonly Row[] = [
    twilight('Astronómico matutino', 'Ast', events?.nightEnd, events?.nauticalDawn ?? null),
    twilight('Náutico matutino', 'Náu', events?.nauticalDawn, events?.dawn ?? null),
    twilight('Civil matutino', 'Civ', events?.dawn, events?.sunrise ?? null),
    twilight('Orto', 'Orto', events?.sunrise),
    twilight('Culminación', 'Cul', noon),
    twilight('Ocaso', 'Oca', events?.sunset),
    twilight('Civil vespertino', 'Civ', events?.sunset, events?.dusk ?? null),
    twilight('Náutico vespertino', 'Náu', events?.dusk, events?.nauticalDusk ?? null),
    twilight('Astronómico vespertino', 'Ast', events?.nauticalDusk, events?.night ?? null),
  ]
  const phase = (name: string, short: string, start: string, end: string, angle = '', hint?: string) => ({ name, short, cells: [start, end, angle], hint })
  const light: readonly Row[] = [
    phase('Primeras luces', 'Pri', at(events?.nightEnd), at(events?.dawn)),
    phase('Luz del alba', 'Alba', at(events?.dawn), at(events?.sunrise)),
    phase('Salida del sol', 'Sale', at(events?.sunrise), '', azimuth(events?.sunrise), 'Azimut'),
    phase('Luz de la mañana', 'Mañ', at(events?.sunrise), at(noon)),
    phase('Mediodía solar', 'Med', at(noon), '', noon && place ? degrees(sunPosition(noon, place.point).altitude, 0) : '—', 'Altura sobre el horizonte'),
    phase('Luz de la tarde', 'Tar', at(noon), at(events?.sunset)),
    phase('Puesta del sol', 'Pone', at(events?.sunset), '', azimuth(events?.sunset), 'Azimut'),
    phase('Luz del ocaso', 'Oca', at(events?.sunset), at(events?.dusk)),
    phase('Últimas luces', 'Últ', at(events?.dusk), at(events?.night)),
    // Strict (Angie, 30-12): without any twilight.
    phase('Noche cerrada', 'Noc', at(events?.night), at(next?.events.nightEnd, false)),
    phase('Medianoche solar', '½Noc', at(midnight, false), '', midnight && place ? degrees(sunAltitude(midnight, place.point), 0) : '—', 'Altura bajo el horizonte'),
  ]
  const golden: readonly Row[] = [
    twilight('Hora azul matutina', 'Azul', events?.dawn, events?.blueHourEnd ?? null),
    twilight('Hora dorada matutina', 'Dor', events?.blueHourEnd, events?.goldenHourEnd ?? null),
    twilight('Hora dorada vespertina', 'Dor', events?.goldenHour, events?.blueHour ?? null),
    twilight('Hora azul vespertina', 'Azul', events?.blueHour, events?.dusk ?? null),
  ]
  // At this moment, whatever the day on screen (like the time to sunset).
  const bearing = point && sunPosition(new Date(now), point).azimuth, { overhead, below, eclipticLongitude, obliquity } = sunOverhead(now)
  const altitude = point && sunAltitude(now, point)
  const spot = ({ latitude, longitude }: GeographicCoordinate) => `${latitude.toFixed(2)}, ${longitude.toFixed(2)}`
  const position: readonly Row[] = [
    { name: 'Azimut', short: 'Az', cells: [bearing === null ? '—' : `${degrees(bearing, 1)} ${compassPoint(bearing)}`], hint: 'Dirección del sol desde el norte, en el sentido del reloj' },
    { name: 'Altura sobre el horizonte', short: 'Alt', cells: [altitude === null ? '—' : degrees(altitude, 1)], hint: 'Horizonte, 0°; cenit, 90°; en negativo, bajo el horizonte' },
    { name: 'Largo de la sombra', short: 'Som', cells: [altitude === null ? '—' : altitude > 0 ? `${shadow(altitude)} ${settings.formats.units === 'metric' ? 'm' : 'ft'}` : 'Sin sol'], hint: `De algo de 1 ${settings.formats.units === 'metric' ? 'm' : 'ft'} de alto, en suelo llano` },
    { name: 'Sol en el cenit', short: 'Cen', cells: [spot(overhead)], hint: 'Punto subsolar: donde el sol está justo encima' },
    { name: 'Sol en el nadir', short: 'Nad', cells: [spot(below)], hint: 'Punto antisolar: donde el sol está justo debajo' },
  ]
  const season = (name: string, short: string, id: Season) => {
    const start = nextSeason(now, id), zone = timeZone ?? clockZone
    return { name, short, cells: [seasonDate(start, zone), formatSolarTime(start, zone, undefined, settings.formats.time).replace(/^0/, '')], hint: `El próximo: ${start.toLocaleDateString('es-ES', { timeZone: zone, dateStyle: 'full' })}` }
  }
  const figure = (name: string, short: string, value: string, hint: string) => ({ name, short, cells: ['', value], hint })
  const hours = sun ? daylight(sun, next) : { day: null, night: null }
  // Order given by Angie (30-12).
  const equinoctial: readonly Row[] = [
    figure('Ecuador celeste', 'Ecu', '0°', 'Prolongación del ecuador en el cielo; desde él se mide la declinación'),
    figure('Eclíptica', 'Ecl', degrees(eclipticLongitude, 1), 'Longitud eclíptica: por dónde va el sol en su recorrido anual, desde el equinoccio de marzo'),
    figure('Declinación', 'Dec', degrees(overhead.latitude, 2), 'Distancia angular del sol al ecuador celeste; en negativo, al sur'),
    season('Equinoccio de marzo', 'E.mar', 'march'),
    season('Equinoccio de septiembre', 'E.sep', 'september'),
    season('Solsticio de junio', 'S.jun', 'june'),
    season('Solsticio de diciembre', 'S.dic', 'december'),
    figure('Trópico de Cáncer', 'Cán', degrees(obliquity, 2), 'Latitud más al norte donde el sol llega al cenit, en el solsticio de junio'),
    figure('Trópico de Capricornio', 'Cap', degrees(-obliquity, 2), 'Latitud más al sur donde el sol llega al cenit, en el solsticio de diciembre'),
    figure('Inclinación axial', 'Incl', degrees(obliquity, 2), 'Inclinación del eje de la Tierra'),
    figure('Duración del día', 'Día', hours.day === null ? '—' : `${Math.floor(hours.day / 60)} h ${hours.day % 60} min`, 'Del orto al ocaso, el día elegido'),
  ]
  const countdown = toSunset !== null ? `${Math.floor(toSunset / 60)} h ${toSunset % 60} min` : sun?.alwaysUp ? 'Día polar' : sun?.alwaysDown ? 'Noche polar' : '—'
  const settingsDisabled = !ready || loading || saving

  const content = <section ref={base} className={styles.base} data-slot="solar-module" data-time-format={settings.formats.time} data-time-zone={timeZone ?? undefined} aria-label="Sol y crepúsculos" data-minimum-scroll-content data-content-fit>
    <div className={`${styles.row} ${styles.date}`} title={dayTitle(day, today)}>{dayTitle(day, today)}</div>
    <div className={styles.row} data-slot="solar-location" title={receiving ? undefined : settings.location?.name}>
      <span>{source}</span>
      <span><span className={styles.full}>{radarActive ? 'Radar On' : 'Radar Off'}</span><i className={styles.radar} data-state={failed ? 'error' : radarActive ? 'on' : 'off'} /></span>
    </div>
    {/* The zone list takes the place of the coordinates: nothing else moves. */}
    {zoneEditorVisible ? <Select aria-label="Zona horaria del punto" value={manualZone ?? 'auto'} options={zoneOptions} disabled={blocked} onValueChange={value => {
      setZoneOverride(value === 'auto' || !radarPoint ? null : { ...radarPoint, timeZone: value, generation })
      setEditingZone(false)
    }} /> : <div className={`${styles.row} ${styles.coordinates} technical-data`} title={point ? coordinates : undefined}><span className={styles.full}>Coordenadas</span><span>{coordinates}</span>{zoneNote && <span>{zoneNote}</span>}</div>}
    {!hideTwilights && <Times title="Crepúsculos" short="Crep." rows={twilights} />}
    {!hideLight && <Times title="Fases de luz" short="Fases" rows={light} />}
    {!hideGolden && <Times title="Hora dorada y hora azul" short="Dorada" rows={golden} />}
    {!hidePosition && <Times title="Posición del sol ahora" short="Ahora" rows={position} />}
    {!hideEquinoctial && <Times title="Línea equinoccial" short="Equin." rows={equinoctial} />}
    <div className={styles.row}><span><Name full="Horas del día" short="Día" /> <b>{clock(hours.day)}</b></span><span><Name full="Horas de la noche" short="Noc" /> <b>{clock(hours.night)}</b></span></div>
    <div className={styles.row}><span title="Tiempo para el ocaso"><Name full="Tiempo para el ocaso" short="Ocaso en" /></span><b>{countdown}</b></div>
  </section>

  return <ContextMenu><ContextMenuTrigger asChild disabled={blocked}>{content}</ContextMenuTrigger>
    <ContextMenuContent aria-label="Sol y crepúsculos">
      <ContextMenuItem disabled={settingsDisabled} onSelect={() => void changeSolar({ hideTwilights: !hideTwilights })}>{hideTwilights ? 'Mostrar Crepúsculos' : 'Ocultar Crepúsculos'}</ContextMenuItem>
      <ContextMenuItem disabled={settingsDisabled} onSelect={() => void changeSolar({ hideLight: !hideLight })}>{hideLight ? 'Mostrar Fases de luz' : 'Ocultar Fases de luz'}</ContextMenuItem>
      <ContextMenuItem disabled={settingsDisabled} onSelect={() => void changeSolar({ hideGolden: !hideGolden })}>{hideGolden ? 'Mostrar Hora dorada y hora azul' : 'Ocultar Hora dorada y hora azul'}</ContextMenuItem>
      <ContextMenuItem disabled={settingsDisabled} onSelect={() => void changeSolar({ hidePosition: !hidePosition })}>{hidePosition ? 'Mostrar Posición del sol' : 'Ocultar Posición del sol'}</ContextMenuItem>
      <ContextMenuItem disabled={settingsDisabled} onSelect={() => void changeSolar({ hideEquinoctial: !hideEquinoctial })}>{hideEquinoctial ? 'Mostrar Línea equinoccial' : 'Ocultar Línea equinoccial'}</ContextMenuItem>
      {receiving && <ContextMenuSeparator />}
      {receiving && (zoneFailed ? <ContextMenuItem onSelect={automaticZone.retry}>Reintentar zona automática</ContextMenuItem>
        : <ContextMenuItem onSelect={() => setEditingZone(value => !value)}>{editingZone ? 'Dejar la zona como está' : 'Corregir zona horaria'}</ContextMenuItem>)}
    </ContextMenuContent>
  </ContextMenu>
}
