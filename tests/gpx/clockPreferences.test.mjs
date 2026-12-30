import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptySettings, validateSettings } from '../../src/features/settings/appSettings.ts'
import { utcOffsetLabels } from '../../src/platform/timeZones.ts'
import { referenceClock } from '../../src/features/clock/timerEngine.ts'
import { placeLabels } from '../../src/features/clock/placeLabels.ts'
import { validateClockPreferences } from '../../src/features/settings/clockPreferences.ts'

test('unos ajustes anteriores, sin los del Reloj, se siguen leyendo con todo a la vista', () => {
  const before = { ...emptySettings() }
  delete before.clock
  assert.deepEqual(validateSettings(before), emptySettings())
  assert.deepEqual(emptySettings().clock, { hideTimerNames: false, hideZulu: false, hideFormat: false, hideOffset: false, hideCity: false })
  assert.deepEqual(validateClockPreferences({ hideTimerNames: true }), { hideTimerNames: true, hideZulu: false, hideFormat: false, hideOffset: false, hideCity: false })
})
test('lo guardado se conserva, con ubicación y sin ella', () => {
  const clock = { hideTimerNames: true, hideZulu: true, hideFormat: true, hideOffset: true, hideCity: true }
  assert.deepEqual(validateSettings({ ...emptySettings(), clock }).clock, clock)
  assert.deepEqual(validateSettings({ ...emptySettings(), clock, location: { name: 'Jaca', latitude: 42.57, longitude: -.55, timeZone: 'Europe/Madrid' } }).clock, clock)
})
test('los valores desconocidos no se aceptan', () => {
  for (const value of [null, [], { hideTimerNames: 'sí' }, { hideZulu: 1 }, { hideCity: 'no' }]) assert.throws(() => validateClockPreferences(value))
})
test('la diferencia con UTC se abrevia por pasos y conserva los minutos', () => {
  assert.deepEqual(utcOffsetLabels('UTC+01:00'), ['UTC+01:00', 'UTC+1', '+1'])
  assert.deepEqual(utcOffsetLabels('UTC+05:30'), ['UTC+05:30', 'UTC+5:30', '+5:30'])
  assert.deepEqual(utcOffsetLabels('UTC+12:45'), ['UTC+12:45', '+12:45'])
  assert.deepEqual(utcOffsetLabels('UTC−10:00'), ['UTC−10:00', 'UTC−10', '−10'])
  assert.deepEqual(utcOffsetLabels('UTC+00:00'), ['UTC+00:00', 'UTC+0', '+0'])
})
test('la ciudad es la de la ubicación; sin nombre, la de la zona horaria', () => {
  const at = (name, timeZone = 'Europe/Madrid') => placeLabels({ name, timeZone }, timeZone)
  assert.deepEqual(at('Jaca'), ['Jaca', 'J'])
  assert.deepEqual(at('Jaca, Huesca, España'), ['Jaca', 'J'])
  assert.deepEqual(at('Santa Cruz de Tenerife'), ['Santa Cruz de Tenerife', 'Santa Cruz', 'S'])
  assert.deepEqual(at('Villanueva del Arzobispo'), ['Villanueva del Arzobispo', 'Villanueva', 'V'])
  assert.deepEqual(at('Donostia / San Sebastián'), ['Donostia / San Sebastián', 'Donostia', 'D'])
  for (const coordinates of ['42.57, -0.55', '42° 34\' 12" N 0° 33\' O', '30T 712345 4716543', '30TYN1234516543', '8CMXHCCX+2V']) assert.deepEqual(at(coordinates), ['Madrid', 'M'])
  assert.deepEqual(placeLabels(null, 'Atlantic/Canary'), ['Canarias', 'C'])
})
test('la hora Zulu sigue el formato de 24 o 12 horas', () => {
  const now = Date.UTC(2026, 11, 30, 13, 5, 9)
  assert.equal(referenceClock(now, 'Europe/Madrid', '24h').zulu, '13:05:09')
  assert.match(referenceClock(now, 'Europe/Madrid', '12h').zulu, /^01:05:09 PM$/)
})
