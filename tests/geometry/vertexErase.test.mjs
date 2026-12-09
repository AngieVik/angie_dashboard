import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { withoutVertex, withoutVertices, sweptOver } from '../../src/features/drawing/vertexErase.ts'

const shape = (kind, points, extra = {}) => ({ id: 's', kind, points, color: '#000000', width: 2, unit: 'world', ...extra })
const P = (x, y) => ({ x, y })

describe('goma sobre un punto', () => {
  test('quita el vértice de una línea y mantiene los nodos en su sitio', () => {
    const s = withoutVertex(shape('line', [P(0, 0), P(1, 0), P(2, 0)], { nodes: [null, 'a', 'b'] }), 1)
    assert.deepEqual(s.points, [P(0, 0), P(2, 0)])
    assert.deepEqual(s.nodes, [null, 'b'])
  })
  test('una línea que se queda con un punto desaparece', () => {
    assert.equal(withoutVertex(shape('line', [P(0, 0), P(1, 0)]), 0), null)
  })
  test('rectángulo pasa a polígono y polígono de dos puntos a línea', () => {
    assert.equal(withoutVertex(shape('rectangle', [P(0, 0), P(1, 0), P(1, 1), P(0, 1)]), 0).kind, 'polygon')
    assert.equal(withoutVertex(shape('polygon', [P(0, 0), P(1, 0), P(1, 1)]), 2).kind, 'line')
  })
  test('circunferencia: el centro se la lleva', () => {
    assert.equal(withoutVertex(shape('ellipse', [P(0, 0)], { radii: P(5, 5) }), 0), null)
  })
  test('curva: el ancla se va con sus tiradores', () => {
    const c = shape('curve', [P(0, 0), P(1, 1), P(2, 1), P(3, 0), P(4, -1), P(5, -1), P(6, 0)])
    const s = withoutVertex(c, 3)
    assert.deepEqual(s.points, [P(0, 0), P(1, 1), P(5, -1), P(6, 0)])
    assert.equal(withoutVertices(c, [0, 3]), null)
  })
  test('la goma pasa por encima de un punto', () => {
    assert.ok(sweptOver(P(5, 3), P(0, 0), P(10, 0), 4))
    assert.ok(!sweptOver(P(5, 6), P(0, 0), P(10, 0), 4))
  })
})
