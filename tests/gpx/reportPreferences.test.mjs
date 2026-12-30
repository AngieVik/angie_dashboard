import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptySettings, validateSettings } from '../../src/features/settings/appSettings.ts'
import { defaultReportPreferences, validateReportPreferences } from '../../src/features/settings/reportPreferences.ts'

test('unos ajustes anteriores, sin los de Informes, se siguen leyendo con los valores iniciales', () => {
  const before = { ...emptySettings() }
  delete before.reports
  assert.deepEqual(validateSettings(before), emptySettings())
})
test('lo guardado se conserva, con ubicación y sin ella, y lo que falta toma su valor inicial', () => {
  const reports = { orientation: 'landscape', previewScale: 'actual' }
  assert.deepEqual(validateSettings({ ...emptySettings(), reports }).reports, reports)
  assert.deepEqual(validateSettings({ ...emptySettings(), reports, location: { name: 'Jaca', latitude: 42.57, longitude: -.55, timeZone: 'Europe/Madrid' } }).reports, reports)
  assert.deepEqual(validateReportPreferences({ orientation: 'landscape' }), { ...defaultReportPreferences(), orientation: 'landscape' })
})
test('los valores desconocidos no se aceptan', () => {
  for (const value of [null, [], { orientation: 'square' }, { previewScale: 2 }]) assert.throws(() => validateReportPreferences(value))
})
