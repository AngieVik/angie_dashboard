import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptySettings, validateSettings } from '../../src/features/settings/appSettings.ts'
import { defaultCalendarPreferences, validateCalendarPreferences } from '../../src/features/settings/calendarPreferences.ts'
import { createCalendarEvent, eventLine, parseCalendarEvents } from '../../src/features/calendar/calendarEvents.ts'

test('unos ajustes anteriores, sin los del Calendario, se siguen leyendo con los valores iniciales', () => {
  const before = { ...emptySettings() }
  delete before.calendar
  assert.deepEqual(validateSettings(before), emptySettings())
})
test('lo elegido se conserva, con ubicación y sin ella', () => {
  const calendar = { eventsPosition: 'right', eventsWidth: 260 }
  assert.deepEqual(validateSettings({ ...emptySettings(), calendar }).calendar, calendar)
  assert.deepEqual(validateSettings({ ...emptySettings(), calendar, location: { name: 'Jaca', latitude: 42.57, longitude: -.55, timeZone: 'Europe/Madrid' } }).calendar, calendar)
  assert.deepEqual(validateCalendarPreferences({ eventsPosition: 'right' }), { ...defaultCalendarPreferences(), eventsPosition: 'right' })
})
test('los valores desconocidos no se aceptan', () => {
  for (const value of [null, [], { eventsPosition: 'left' }, { eventsWidth: 5 }, { eventsWidth: '200' }]) assert.throws(() => validateCalendarPreferences(value))
})
test('un título de varias líneas se guarda y se lee tal cual, y cabe en una donde solo hay una', () => {
  const event = createCalendarEvent({ title: ' Salida\nZona A \n Dorsales\n', startDate: '2026-12-30', endDate: '2026-12-31', time: null, color: '#ffffff' })
  assert.equal(event.title, 'Salida\nZona A \n Dorsales')
  assert.deepEqual(parseCalendarEvents(JSON.parse(JSON.stringify([event]))), [event])
  assert.equal(eventLine(event.title), 'Salida Zona A Dorsales')
})
