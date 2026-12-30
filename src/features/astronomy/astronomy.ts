import { TZDate } from '@date-fns/tz'
import { addTime, getMoonIllumination, getPosition, getTimes } from 'suncalc'
import { isCalendarDate } from '../calendar/calendarEvents'
import type { GeographicCoordinate } from '../coordinates/coordinateTypes'
import type { FormatPreferences } from '../settings/formatPreferences'
import { formatClockTime } from '@/platform/formatting'
import { zonedDateKey } from '@/platform/timeZones'

// Blue hour from −6° to −4° and golden hour from −4° to 6°, as PhotoPills: there is no official definition. The 6° ones come with suncalc.
addTime(-4, 'blueHourEnd', 'blueHour')
const SOLAR_EVENTS = ['sunrise', 'sunset', 'dawn', 'dusk', 'nauticalDawn', 'nauticalDusk', 'nightEnd', 'night', 'blueHourEnd', 'blueHour', 'goldenHourEnd', 'goldenHour'] as const
export type SolarEvent = typeof SOLAR_EVENTS[number]

export function zonedNoon(day: string, timeZone: string) {
  if (!isCalendarDate(day)) throw new Error('Fecha no válida.')
  const year = Number(day.slice(0, 4)), month = Number(day.slice(5, 7)), date = Number(day.slice(8, 10))
  const result = new TZDate(0, timeZone)
  result.setFullYear(year, month - 1, date)
  result.setHours(12, 0, 0, 0)
  return result
}

export function solarDay(day: string, point: GeographicCoordinate, timeZone: string) {
  const middle = zonedNoon(day, timeZone)
  const start = new TZDate(Number(middle), timeZone), end = new TZDate(Number(middle), timeZone)
  start.setHours(0, 0, 0, 0); end.setHours(23, 59, 59, 999)
  const offsets = new Set([start, middle, end].map(date => -date.getTimezoneOffset()))
  // Choose the solar cycle whose noon belongs to the selected civil date, including DST.
  // Its twilight can cross midnight; keep it attached to the same sunrise/sunset.
  const candidates = [...offsets].flatMap(offset => [-1, 0, 1].map(delta => getTimes(new Date(Number(middle) + delta * 86_400_000), point.latitude, point.longitude, 0, offset)))
  const cycle = candidates.filter(times => zonedDateKey(times.solarNoon, timeZone) === day)
    .sort((a, b) => Math.abs(Number(a.solarNoon) - Number(middle)) - Math.abs(Number(b.solarNoon) - Number(middle)))[0]
    ?? getTimes(middle, point.latitude, point.longitude, 0, -middle.getTimezoneOffset())
  const events = Object.fromEntries(SOLAR_EVENTS.map(name => [name, cycle[name] instanceof Date && Number.isFinite(Number(cycle[name])) ? cycle[name] : null])) as Record<SolarEvent, Date | null>
  return { events, solarNoon: cycle.solarNoon, alwaysUp: Boolean(cycle.alwaysUp), alwaysDown: Boolean(cycle.alwaysDown) }
}

export type SolarDay = ReturnType<typeof solarDay>

/** The next or previous calendar day; null outside the supported dates. */
export function shiftDay(day: string, days: number) {
  const result = new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10)
  return isCalendarDate(result) ? result : null
}

/** Azimuth in degrees clockwise from north, and apparent altitude over the horizon. */
export function sunPosition(date: Date, point: GeographicCoordinate) { return getPosition(date, point.latitude, point.longitude) }

const RADIANS = Math.PI / 180
/** Where the sun is overhead at that moment (subsolar point); on the opposite side of the Earth it is at the nadir. NOAA formulas, to about 0.01°. */
export function sunOverhead(date: Date | number) {
  const century = (Number(date) / 86_400_000 + 2440587.5 - 2451545) / 36525
  const longitude = 280.46646 + century * (36000.76983 + century * .0003032), anomaly = (357.52911 + century * (35999.05029 - .0001537 * century)) * RADIANS
  const eccentricity = .016708634 - century * .000042037, node = (125.04 - 1934.136 * century) * RADIANS
  const center = Math.sin(anomaly) * (1.914602 - century * .004817) + Math.sin(2 * anomaly) * (.019993 - .000101 * century) + Math.sin(3 * anomaly) * .000289
  const apparent = (longitude + center - .00569 - .00478 * Math.sin(node)) * RADIANS, obliquity = (23.4392911 - .0130042 * century + .00256 * Math.cos(node)) * RADIANS
  const latitude = Math.asin(Math.sin(obliquity) * Math.sin(apparent)) / RADIANS
  const y = Math.tan(obliquity / 2) ** 2, mean = longitude * RADIANS
  const equation = 4 / RADIANS * (y * Math.sin(2 * mean) - 2 * eccentricity * Math.sin(anomaly) + 4 * eccentricity * y * Math.sin(anomaly) * Math.cos(2 * mean)
    - y * y / 2 * Math.sin(4 * mean) - 1.25 * eccentricity ** 2 * Math.sin(2 * anomaly))
  const minutes = Number(date) / 60_000 % 1440
  const east = wrap(-(minutes - 720 + equation) / 4)
  return { eclipticLongitude: ((apparent / RADIANS) % 360 + 360) % 360, obliquity: obliquity / RADIANS, overhead: { latitude, longitude: east }, below: { latitude: -latitude, longitude: wrap(east + 180) } }
}
const wrap = (longitude: number) => ((longitude + 180) % 360 + 360) % 360 - 180

/** Altitude at a moment: as seen (with refraction) while the sun is up, and the geometric one after sunset, like the −6°, −12° and −18° of the twilights. */
export function sunAltitude(date: Date | number, point: GeographicCoordinate) {
  const { overhead } = sunOverhead(date), latitude = point.latitude * RADIANS, declination = overhead.latitude * RADIANS
  const geometric = Math.asin(Math.sin(latitude) * Math.sin(declination) + Math.cos(latitude) * Math.cos(declination) * Math.cos((point.longitude - overhead.longitude) * RADIANS)) / RADIANS
  return geometric > -.833 ? sunPosition(new Date(date), point).altitude : geometric
}

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'] as const
export const compassPoint = (azimuth: number) => COMPASS[Math.round(azimuth / 22.5) % 16]

// Whole minutes, as the times are written: the durations match what is read.
const minute = (date: Date | number) => Math.floor(Number(date) / 60_000)

/** Minutes with the sun up on that day, and from its sunset to the next sunrise. */
export function daylight(sun: SolarDay, next: SolarDay | null) {
  if (sun.alwaysUp) return { day: 1440, night: 0 }
  if (sun.alwaysDown) return { day: 0, night: 1440 }
  const { sunrise, sunset } = sun.events, nextSunrise = next?.events.sunrise
  return { day: sunrise && sunset ? minute(sunset) - minute(sunrise) : null, night: sunset && nextSunrise ? minute(nextSunrise) - minute(sunset) : null }
}

/** Minutes to the next sunset from now: today's or, once past, tomorrow's. Null when neither day has one. */
export function minutesToSunset(now: number, point: GeographicCoordinate, timeZone: string) {
  const today = zonedDateKey(now, timeZone)
  // Far from the poles today or tomorrow is enough; near them the sunset of the previous cycle can fall after midnight.
  const pending = [-1, 0, 1].flatMap(days => {
    const day = shiftDay(today, days), sunset = day ? solarDay(day, point, timeZone).events.sunset : null
    return sunset && minute(sunset) >= minute(now) ? [minute(sunset) - minute(now)] : []
  })
  return pending.length ? Math.min(...pending) : null
}

const moonNames = ['Luna nueva', 'Creciente', 'Cuarto creciente', 'Gibosa creciente', 'Luna llena', 'Gibosa menguante', 'Cuarto menguante', 'Menguante'] as const
export function moonPhase(day: string, timeZone: string) {
  const illumination = getMoonIllumination(zonedNoon(day, timeZone))
  return { ...illumination, name: moonNames[Math.round(illumination.phase * 8) % 8] }
}

export function formatSolarTime(date: Date | null, timeZone: string, day?: string, timeFormat: FormatPreferences['time'] = '24h') {
  if (!date) return '—'
  const time = new Intl.DateTimeFormat('es-ES', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date)
  const offset = day ? Math.round((Date.parse(zonedDateKey(date, timeZone)) - Date.parse(day)) / 86_400_000) : 0
  return formatClockTime(time, timeFormat) + (offset ? ` (${offset > 0 ? '+' : ''}${offset})` : '')
}
