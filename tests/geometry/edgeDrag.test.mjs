import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createEdgePush, EDGE_DELAY, EDGE_ZONE, edgePull, squeezeMinimum, squeezeWidth } from '../../src/layout/edgeDrag.ts'
import { findVisiblePlacement } from '../../src/layout/findModulePlacement.ts'

test('manda el puntero: el borde tira solo cuando él llega a su franja, más cuanto más adentro', () => {
  assert.equal(edgePull(500, 0, 1000), 0)
  assert.equal(edgePull(EDGE_ZONE, 0, 1000), 0)
  assert.equal(edgePull(1000 - EDGE_ZONE, 0, 1000), 0)
  assert.ok(edgePull(0, 0, 1000) < 0)
  assert.ok(edgePull(1000, 0, 1000) > 0)
  assert.ok(edgePull(1030, 0, 1000) > edgePull(1000, 0, 1000))
})
test('pasar un momento por el borde no mueve el escritorio; quedarse en él, sí, con un tope', () => {
  const push = createEdgePush(0)
  assert.equal(push(6, 1000), 0)
  assert.equal(push(6, 1000 + EDGE_DELAY - 1), 0)
  assert.ok(push(6, 1000 + EDGE_DELAY) > 0)
  assert.ok(push(-6, 1000 + 2 * EDGE_DELAY) === 0)
  assert.ok(push(-6, 1000 + 4 * EDGE_DELAY) < 0)
  assert.equal(push(0, 5000), 0)
  assert.equal(push(6, 5010), 0)
  push(5000, 6000)
  assert.equal(push(5000, 7000), push(10000, 7000))
})
test('un gesto que empieza junto al borde no mueve el escritorio hasta que va hacia él', () => {
  const push = createEdgePush(5)
  assert.equal(push(5, 0), 0)
  assert.equal(push(6, 5000), 0)
  push(12, 5010)
  assert.ok(push(12, 5010 + EDGE_DELAY) > 0)
  const back = createEdgePush(5)
  back(0, 0); back(5, 10)
  assert.ok(back(5, 10 + EDGE_DELAY) > 0)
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
test('Pizarra y Plano se estrechan aunque no quepan todos sus botones; el resto respeta su contenido', () => {
  assert.equal(squeezeMinimum('board', 464), 240)
  assert.equal(squeezeMinimum('plan', 507), 240)
  assert.equal(squeezeMinimum('coordinates', 419), 419)
})
