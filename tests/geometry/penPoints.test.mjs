import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { anchorsOf, fromAnchors, mirrored, nextPointType, pointType, shapedFigure } from '../../src/features/drawing/penPoints.ts'

const shape = (kind, points, extra = {}) => ({ id: 's', kind, points, color: '#000000', width: 2, unit: 'world', ...extra })
const P = (x, y) => ({ x, y })
const line = shape('line', [P(0, 0), P(6, 0), P(12, 6)], { nodes: [null, 'a', null] })

describe('Moldeador', () => {
  test('una línea sin tiradores se lee como puntos normales y vuelve igual', () => {
    const { anchors, closed } = anchorsOf(line)
    assert.equal(closed, false)
    assert.deepEqual(anchors.map((_, k) => pointType(anchors, k)), ['corner', 'corner', 'corner'])
    assert.deepEqual(fromAnchors(line, anchors, closed), line)
  })
  test('tiradores simétricos: la línea pasa a curva y el nodo sigue en su punto', () => {
    const s = shapedFigure(line, [1], 'smooth')
    assert.equal(s.kind, 'curve')
    assert.equal(s.points.length, 7)
    assert.deepEqual(s.points[3], P(6, 0))
    assert.equal(s.nodes[3], 'a')
    const { anchors } = anchorsOf(s)
    assert.equal(pointType(anchors, 1), 'smooth')
    // Along the line from the previous to the next point, a sixth each way.
    assert.deepEqual(anchors[1].out, P(8, 1))
    assert.deepEqual(anchors[1].in, P(4, -1))
  })
  test('un tirador a un lado y al otro', () => {
    const out = anchorsOf(shapedFigure(line, [1], 'out')).anchors[1], back = anchorsOf(shapedFigure(line, [1], 'in')).anchors[1]
    assert.deepEqual(out.in, P(6, 0)); assert.notDeepEqual(out.out, P(6, 0))
    assert.deepEqual(back.out, P(6, 0)); assert.notDeepEqual(back.in, P(6, 0))
  })
  test('asimétricos: dos tiradores que no se reflejan', () => {
    const s = shapedFigure(line, [1], 'free'), { anchors } = anchorsOf(s)
    assert.equal(pointType(anchors, 1), 'free')
    assert.equal(mirrored(s.points, 2, 4), false)
  })
  test('punto normal en todos: la curva vuelve a ser línea', () => {
    const s = shapedFigure(shapedFigure(line, [1], 'smooth'), [1], 'corner')
    assert.equal(s.kind, 'line')
    assert.deepEqual(s.points, line.points)
    assert.deepEqual(s.nodes, line.nodes)
  })
  test('un polígono cerrado sigue cerrado como curva', () => {
    const square = shape('polygon', [P(0, 0), P(10, 0), P(10, 10), P(0, 10)])
    const s = shapedFigure(square, [0, 2], 'smooth')
    assert.equal(s.kind, 'curve')
    assert.equal(s.points.length, 12)
    assert.equal(anchorsOf(s).closed, true)
  })
  test('tiradores reflejados se mueven juntos; si no, cada uno solo', () => {
    const s = shapedFigure(line, [1], 'smooth')
    assert.equal(mirrored(s.points, 4, 2), true)
  })
})

describe('Alt + clic en un nodo', () => {
  test('recorre salida, entrada, simétrico, asimétrico y sin tiradores', () => {
    let s = line
    const seen = Array.from({ length: 5 }, () => { s = nextPointType(s, 1); return pointType(anchorsOf(s).anchors, 1) })
    assert.deepEqual(seen, ['out', 'in', 'smooth', 'free', 'corner'])
    assert.deepEqual(s.points.filter((_, i) => i % 3 === 0 || s.kind === 'line').map(q => [q.x, q.y]), [[0, 0], [6, 0], [12, 6]])
  })
})
