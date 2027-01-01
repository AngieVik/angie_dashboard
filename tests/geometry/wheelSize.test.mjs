import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sizesWithWheel, wheelFactor } from '../../src/layout/wheelSize.ts'

const wheel = (values = {}) => ({ deltaX: 0, deltaY: 0, deltaMode: 0, altKey: false, ctrlKey: false, shiftKey: false, ...values })

test('cada paso de rueda amplía o reduce un 10 %, y uno deshace el otro', () => {
  assert.equal(wheelFactor(wheel({ deltaY: -100 })), 1.1)
  assert.ok(Math.abs(wheelFactor(wheel({ deltaY: -100 })) * wheelFactor(wheel({ deltaY: 100 })) - 1) < 1e-12)
  assert.equal(wheelFactor(wheel()), 1)
})
test('la rueda con Mayús cuenta igual si el navegador la da como horizontal', () => {
  assert.equal(wheelFactor(wheel({ deltaX: -100, shiftKey: true })), 1.1)
})
test('la rueda por líneas o por páginas se convierte a píxeles', () => {
  assert.equal(wheelFactor(wheel({ deltaY: -3, deltaMode: 1 })), wheelFactor(wheel({ deltaY: -48 })))
  assert.equal(wheelFactor(wheel({ deltaY: -1, deltaMode: 2 }), 200), wheelFactor(wheel({ deltaY: -200 })))
})
test('solo Mayús + rueda cambia el tamaño: sola desplaza, con Alt es del escritorio y con Ctrl, del navegador', () => {
  assert.equal(sizesWithWheel(wheel({ shiftKey: true })), true)
  assert.equal(sizesWithWheel(wheel()), false)
  assert.equal(sizesWithWheel(wheel({ shiftKey: true, altKey: true })), false)
  assert.equal(sizesWithWheel(wheel({ shiftKey: true, ctrlKey: true })), false)
})
