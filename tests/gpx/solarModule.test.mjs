import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptySettings, validateSettings } from '../../src/features/settings/appSettings.ts'
import { daylight, minutesToSunset, shiftDay, solarDay, sunAltitude, sunOverhead, sunPosition } from '../../src/features/astronomy/astronomy.ts'
import { SEASONS, nextSeason, seasonStart } from '../../src/features/astronomy/seasons.ts'

const zone = 'Europe/Madrid', point = { latitude: 36.79271, longitude: -3.19832 }
const time = date => new Intl.DateTimeFormat('es-ES', { timeZone: zone, timeStyle: 'short' }).format(date)

test('30-12-2026 en Almería: horas, azimut y altura (contrastado con las fórmulas de la NOAA)', () => {
  const sun = solarDay('2026-12-30', point, zone), { events } = sun
  assert.deepEqual([events.nightEnd, events.nauticalDawn, events.dawn, events.sunrise, sun.solarNoon, events.sunset, events.dusk, events.nauticalDusk, events.night].map(time),
    ['6:52', '7:23', '7:56', '8:25', '13:15', '18:05', '18:34', '19:06', '19:38'])
  assert.equal(sunPosition(events.sunrise, point).azimuth.toFixed(1), '118.7')
  assert.equal(sunPosition(events.sunset, point).azimuth.toFixed(1), '241.3')
  assert.equal(Math.round(sunPosition(sun.solarNoon, point).altitude), 30)
  assert.deepEqual(daylight(sun, solarDay('2026-12-31', point, zone)), { day: 580, night: 860 })
})
test('pasado el ocaso cuenta hasta el del día siguiente', () => {
  assert.equal(minutesToSunset(Date.parse('2026-12-30T17:00:30Z'), point, zone), 5)
  assert.equal(minutesToSunset(Date.parse('2026-12-30T17:05:50Z'), point, zone), 0)
  assert.equal(minutesToSunset(Date.parse('2026-12-30T17:06:00Z'), point, zone), 1440)
})
test('sin ocaso cerca de los polos, y último día admitido', () => {
  const north = { latitude: 69.65, longitude: 18.96 }
  assert.equal(minutesToSunset(Date.parse('2027-06-21T12:00:00Z'), north, 'Europe/Oslo'), null)
  assert.deepEqual(daylight(solarDay('2027-06-21', north, 'Europe/Oslo'), null), { day: 1440, night: 0 })
  assert.equal(shiftDay('2026-12-31', 1), '2027-01-01')
  assert.equal(shiftDay('9999-12-31', 1), null)
})
test('punto subsolar y antisolar: allí el sol está en el cenit y en el nadir', () => {
  for (const now of ['2026-12-30T18:50:00Z', '2027-03-20T00:10:00Z', '2027-06-21T12:00:00Z', '2027-10-05T23:59:00Z']) {
    const { overhead, below } = sunOverhead(Date.parse(now))
    assert.ok(sunPosition(new Date(now), overhead).altitude > 89.98, now)
    assert.ok(sunAltitude(Date.parse(now), below) < -89.98, now)
  }
  // Al acabar cada crepúsculo, la altura que lo define.
  const { events } = solarDay('2026-12-30', point, zone)
  assert.deepEqual([events.dusk, events.nauticalDusk, events.night].map(date => Math.round(sunAltitude(date, point) * 20) / 20), [-6, -12, -18])
})
test('las tablas ocultas se guardan; unos ajustes anteriores las muestran', () => {
  const before = { ...emptySettings() }
  delete before.solar
  assert.deepEqual(validateSettings(before).solar, { hideTwilights: false, hideLight: false, hidePosition: false, hideGolden: false, hideEquinoctial: false })
  assert.deepEqual(validateSettings({ ...emptySettings(), solar: { hideLight: true } }).solar, { hideTwilights: false, hideLight: true, hidePosition: false, hideGolden: false, hideEquinoctial: false })
  assert.throws(() => validateSettings({ ...emptySettings(), solar: { hideLight: 'sí' } }))
})
test('equinoccios y solsticios de 2027, con las horas del USNO y del IGN', () => {
  const expected = ['2027-03-20T20:25Z', '2027-06-21T14:11Z', '2027-09-23T06:02Z', '2027-12-22T02:42Z']
  SEASONS.forEach((season, index) => assert.ok(Math.abs(seasonStart(2027, season) - Date.parse(expected[index])) < 90_000, season))
  assert.equal(nextSeason(Date.parse('2026-12-30T12:00:00Z'), 'december').getUTCFullYear(), 2027)
  assert.equal(nextSeason(Date.parse('2027-03-20T12:00:00Z'), 'march').getUTCFullYear(), 2027)
})
test('hora azul de −6° a −4° y hora dorada de −4° a 6°', () => {
  const { events } = solarDay('2026-12-30', point, zone)
  assert.deepEqual([events.blueHourEnd, events.goldenHourEnd, events.goldenHour, events.blueHour].map(date => Math.round(sunAltitude(date, point))), [-4, 6, 6, -4])
})
