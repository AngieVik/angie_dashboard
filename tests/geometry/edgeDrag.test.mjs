import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EDGE_RESISTANCE, edgeReturnSpeed, edgeSpeed, squeezeMinimum, squeezeWidth } from '../../src/layout/edgeDrag.ts'
import { findVisiblePlacement } from '../../src/layout/findModulePlacement.ts'

test('rozar un borde no mueve el escritorio; pasarlo, sí, con un tope', () => {
  assert.equal(edgeSpeed(EDGE_RESISTANCE), 0)
  assert.ok(edgeSpeed(EDGE_RESISTANCE + 10) > 0)
  assert.equal(edgeSpeed(5000), edgeSpeed(10000))
})
test('contra la izquierda se estrechan las ventanas grandes hasta su mínimo; las pequeñas, no', () => {
  assert.equal(squeezeWidth(400, 100, 90), 300)
  assert.equal(squeezeWidth(400, 1000, 90), 90)
  assert.equal(squeezeWidth(400, 0, 90), 400)
  assert.equal(squeezeWidth(240, 100, 90), 240)
})
test('una ventana abierta a mano queda entera a la vista, haya hueco o no', () => {
  const visible = { width: 800, height: 500 }, origin = { x: 300, y: 200 }, inside = ({ x, y, width, height }) => x >= 300 && y >= 200 && x + width <= 1100 && y + height <= 700
  const full = [{ x: 300, y: 200, width: 800, height: 500 }], half = [{ x: 300, y: 200, width: 400, height: 500 }]
  const place = occupied => findVisiblePlacement({ id: 'board', size: { width: 400, height: 420 }, origin }, occupied, visible).layout
  assert.ok(inside(place(full)))
  assert.ok(place(full).y >= 227)
  assert.deepEqual([place(half).x, place(half).y], [700, 200])
})
test('una ventana mayor que lo visible se abre en su esquina', () => {
  const { x, y } = findVisiblePlacement({ id: 'board', size: { width: 900, height: 900 }, origin: { x: 10, y: 20 } }, [], { width: 500, height: 400 }).layout
  assert.deepEqual([x, y], [10, 20])
})
test('hacia la izquierda y arriba el escritorio vuelve con el puntero junto al borde, no al rozarlo', () => {
  assert.equal(edgeReturnSpeed(0, 0), 0)
  assert.equal(edgeReturnSpeed(3, 10), 0)
  assert.ok(edgeReturnSpeed(12, 0) > 150)
  assert.ok(edgeReturnSpeed(12, -20) > edgeReturnSpeed(12, 0))
})
test('Pizarra y Plano se estrechan aunque no quepan todos sus botones; el resto respeta su contenido', () => {
  assert.equal(squeezeMinimum('board', 464), 240)
  assert.equal(squeezeMinimum('plan', 507), 240)
  assert.equal(squeezeMinimum('coordinates', 419), 419)
})
