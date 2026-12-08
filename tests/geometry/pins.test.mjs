import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { clampPinSize, pinBaseLength, pinScreenLength, reachablePinLength, roundPinSize, withPinUnit } from '../../src/features/elements/pinSize.ts'
import { defaultPinPreferences, initialPinSize, validatePinPreferences } from '../../src/features/settings/pinPreferences.ts'
import { near } from './helpers.mjs'

const visual = (size, unit) => ({ type: 'emoji', emoji: '🚑', size, unit })

describe('tamaño de los pines', () => {
  test('en px depende solo del zoom del módulo', () => {
    assert.equal(pinScreenLength(visual(40, 'screen'), 999, 1.5), 60)
  })
  test('en metros respeta el tope en pantalla del Plano', () => {
    const shown = { min: 12, max: 300 }
    assert.equal(pinScreenLength(visual(1, 'world'), 2, 1, shown), 12)
    assert.equal(pinScreenLength(visual(1000, 'world'), 2, 1, shown), 300)
    assert.equal(pinScreenLength(visual(50, 'world'), 2, 1, shown), 100)
  })
  test('en la Pizarra (sin tope) va a escala real', () => {
    assert.equal(pinScreenLength(visual(0.05, 'world'), 3780, 1, null), 189)
  })
  test('clampPinSize ajusta al rango y rechaza lo que no es número', () => {
    assert.equal(clampPinSize('screen', 5, { min: 10, max: 300 }), 10)
    assert.throws(() => clampPinSize('screen', Number.NaN))
  })
  test('el tirador se para en el límite', () => {
    assert.equal(reachablePinLength(visual(40, 'screen'), 1000, 1, 1, { min: 10, max: 300 }), 300)
  })
  test('roundPinSize redondea más fino en pines pequeños', () => {
    assert.equal(roundPinSize(3.14159), 3.1)
    assert.equal(roundPinSize(47.6), 48)
    assert.equal(roundPinSize(512), 510)
  })
  test('withPinUnit cambia de unidad manteniendo lo que se ve', () => {
    const range = { world: { min: .01, max: 100 }, screen: { min: 10, max: 300 } }
    const world = withPinUnit(visual(40, 'screen'), 'world', 400, 1, { range, shown: null, step: .01 })
    assert.equal(world.unit, 'world')
    near(assert, world.size, .1, 1e-9)
    const same = visual(40, 'screen')
    assert.equal(withPinUnit(same, 'screen', 400), same)
  })
  test('pinBaseLength es el lado largo de la caja base', () => {
    assert.equal(pinBaseLength(visual(1, 'screen')), 64)
  })
})

describe('Configuración de pines', () => {
  test('los valores por defecto son válidos', () => {
    for (const surface of ['board', 'plan']) assert.deepEqual(validatePinPreferences(defaultPinPreferences(surface), surface), defaultPinPreferences(surface))
  })
  test('una configuración antigua sin pines toma los de por defecto', () => {
    assert.deepEqual(validatePinPreferences(undefined, 'plan'), defaultPinPreferences('plan'))
    assert.deepEqual(validatePinPreferences({ initial: { size: 2, unit: 'world' } }, 'board').world, defaultPinPreferences('board').world)
  })
  test('rechaza mínimos mayores que los máximos y unidades raras', () => {
    assert.equal(validatePinPreferences({ screen: { min: 300, max: 10 } }, 'board'), null)
    assert.equal(validatePinPreferences({ initial: { size: 2, unit: 'km' } }, 'board'), null)
  })
  test('el tamaño inicial queda dentro de los límites', () => {
    const pins = { ...defaultPinPreferences('plan'), initial: { size: 5, unit: 'screen' } }
    assert.deepEqual(initialPinSize(pins), { size: 10, unit: 'screen' })
  })
})
