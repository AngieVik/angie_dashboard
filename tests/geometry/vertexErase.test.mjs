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

describe('goma sobre un segmento', async () => {
  const { withoutSides } = await import('../../src/features/drawing/vertexErase.ts')
  let n = 0; const id = () => 'n' + (++n)
  test('línea abierta: quita el tramo y quedan dos líneas', () => {
    const parts = withoutSides(shape('line', [P(0, 0), P(1, 0), P(2, 0), P(3, 0)], { nodes: ['a', null, null, 'b'] }), [1], id)
    assert.deepEqual(parts.map(p => p.points), [[P(0, 0), P(1, 0)], [P(2, 0), P(3, 0)]])
    assert.equal(parts[0].id, 's'); assert.deepEqual(parts[0].nodes, ['a', null]); assert.deepEqual(parts[1].nodes, [null, 'b'])
  })
  test('tramo del extremo: la parte de un punto desaparece', () => {
    assert.deepEqual(withoutSides(shape('line', [P(0, 0), P(1, 0), P(2, 0)]), [0], id).map(p => p.points), [[P(1, 0), P(2, 0)]])
    assert.deepEqual(withoutSides(shape('line', [P(0, 0), P(1, 0)]), [0], id), [])
  })
  test('polígono: se abre en el tramo quitado', () => {
    const parts = withoutSides(shape('rectangle', [P(0, 0), P(1, 0), P(1, 1), P(0, 1)]), [3], id)
    assert.equal(parts.length, 1); assert.equal(parts[0].kind, 'line')
    assert.deepEqual(parts[0].points, [P(0, 0), P(1, 0), P(1, 1), P(0, 1)])
    assert.deepEqual(withoutSides(shape('polygon', [P(0, 0), P(1, 0), P(1, 1)]), [0, 1], id).map(p => p.points), [[P(1, 1), P(0, 0)]])
  })
  test('curva: quita el tramo entre dos anclas', () => {
    const c = shape('curve', [P(0, 0), P(1, 1), P(2, 1), P(3, 0), P(4, -1), P(5, -1), P(6, 0)])
    assert.deepEqual(withoutSides(c, [1], id).map(p => p.points), [[P(0, 0), P(1, 1), P(2, 1), P(3, 0)]])
    const closed = shape('curve', [P(0, 0), P(1, 1), P(2, 1), P(3, 0), P(4, -1), P(5, -1), P(6, 0), P(7, 1), P(8, 1)])
    assert.deepEqual(withoutSides(closed, [2], id).map(p => p.points), [[P(0, 0), P(1, 1), P(2, 1), P(3, 0), P(4, -1), P(5, -1), P(6, 0)]])
  })
  test('circunferencia: sin tramos, se va entera', () => {
    assert.deepEqual(withoutSides(shape('ellipse', [P(0, 0)], { radii: P(5, 5) }), [0], id), [])
  })
})
