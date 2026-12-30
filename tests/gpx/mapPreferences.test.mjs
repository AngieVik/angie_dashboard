import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptySettings, validateSettings } from '../../src/features/settings/appSettings.ts'
import { defaultMapPreferences, validateMapPreferences } from '../../src/features/settings/mapPreferences.ts'

test('unos ajustes anteriores, sin los del Mapa, se siguen leyendo con los valores iniciales', () => {
  const before = { ...emptySettings() }
  delete before.map
  assert.deepEqual(validateSettings(before), emptySettings())
})
test('lo guardado se conserva y lo que falta toma su valor inicial', () => {
  const read = validateMapPreferences({ follow: { on: true, mode: 'interval', seconds: 30 }, search: { collapsed: true, color: '#aabbcc' } })
  assert.deepEqual(read.follow, { on: true, mode: 'interval', seconds: 30 })
  assert.deepEqual(read.search, { collapsed: true, color: '#AABBCC', opacity: 85, text: null })
  assert.deepEqual(read.zoomButtons, defaultMapPreferences().zoomButtons)
  assert.deepEqual(validateMapPreferences({ zoomButtons: { visible: false, opacity: 40 } }).zoomButtons, { visible: false, color: null, opacity: 40, text: null })
  assert.equal(validateMapPreferences({ scale: { text: '#ff0000' } }).scale.text, '#FF0000')
  assert.deepEqual(read.scale, defaultMapPreferences().scale)
  assert.deepEqual(validateMapPreferences(read), read)
})
test('los valores fuera de límites no se aceptan', () => {
  for (const value of [null, { follow: { seconds: 0 } }, { follow: { seconds: 2.5 } }, { scale: { size: 9000 } }, { zoomLevel: { shown: 'a veces' } }, { zoomButtons: { visible: 'no' } }, { accuracy: { opacity: 101 } }, { search: { color: 'red' } }, { search: { text: 'red' } }])
    assert.throws(() => validateMapPreferences(value))
})
