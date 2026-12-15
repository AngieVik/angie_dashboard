import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { arrowHeads, dashPattern, fillable, lineLoops, loopsPath, trimmedForArrows, withStyle } from '../../src/features/drawing/shapeStyle.ts'
import { near, shape } from './helpers.mjs'

describe('estilo de las figuras', () => {
  test('el patrón de discontinua y puntos crece con el grosor', () => {
    assert.equal(dashPattern(undefined, 3), null)
    assert.deepEqual(dashPattern('dash', 4), [12, 8])
    assert.deepEqual(dashPattern('dash', 1), [4, 3])
    assert.equal(dashPattern('dot', 4)[1], 8)
  })
  test('los patrones de guiones van en anchos de línea (mínimo 2 px por ancho)', () => {
    assert.deepEqual(dashPattern('4 2 1 2', 3), [12, 6, 3, 6])
    assert.deepEqual(dashPattern('1 1', 1), [2, 2])
    assert.equal(dashPattern('x', 3), null)
  })
  test('los marcadores se colocan en el extremo con su forma', () => {
    const points = [{ x: 0, y: 0 }, { x: 100, y: 0 }]
    const [dot] = arrowHeads(points, 'end', 2, 'dot')
    assert.equal(dot.length, 16); near(assert, dot.reduce((t, q) => t + q.x, 0) / 16, 100)
    const [barbed] = arrowHeads(points, 'end', 2, 'barbed')
    assert.deepEqual(barbed[0], { x: 100, y: 0 }); assert.equal(barbed.length, 4)
    assert.deepEqual(trimmedForArrows(points, 'end', 2, 'square'), points)
    near(assert, trimmedForArrows(points, 'end', 2, 'barbed')[1].x, 96)
    assert.equal('marker' in withStyle(shape({ points }), { arrows: undefined, marker: 'dot' }), false)
  })
  test('las flechas tienen la punta en el extremo y apuntan hacia fuera', () => {
    const points = [{ x: 0, y: 0 }, { x: 100, y: 0 }]
    const [start, end] = arrowHeads(points, 'both', 2)
    assert.deepEqual(start[0], { x: 0, y: 0 })
    assert.deepEqual(end[0], { x: 100, y: 0 })
    near(assert, end[1].x, 92); near(assert, Math.abs(end[1].y), 4)
    assert.equal(arrowHeads(points, 'end', 2).length, 1)
    assert.equal(arrowHeads(points, undefined, 2).length, 0)
  })
  test('con flechas la línea se recorta para no asomar por la punta', () => {
    const trimmed = trimmedForArrows([{ x: 0, y: 0 }, { x: 100, y: 0 }], 'end', 2)
    assert.deepEqual(trimmed[0], { x: 0, y: 0 })
    near(assert, trimmed[1].x, 100 - 8 * .8)
  })
  test('withStyle solo guarda lo que aplica a cada figura', () => {
    const line = shape({ points: [{ x: 0, y: 0 }, { x: 1, y: 0 }] }), polygon = shape({ kind: 'polygon', points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }] })
    assert.equal(withStyle(line, { fill: '#FFFFFF' }).fill, undefined)
    assert.equal(withStyle(polygon, { arrows: 'end' }).arrows, undefined)
    const filled = withStyle(polygon, { fill: '#FFFFFF', fillOpacity: .3 })
    assert.equal(filled.fill, '#FFFFFF'); assert.equal(filled.fillOpacity, .3)
    assert.equal('fillOpacity' in withStyle(filled, { fillOpacity: 1 }), false)
    assert.equal('fill' in withStyle(filled, { fill: undefined }), false)
    assert.equal('dash' in withStyle(withStyle(line, { dash: 'dot' }), { dash: undefined }), false)
  })
})

describe('relleno del bucle de una línea', () => {
  const p = (x, y) => ({ x, y })
  test('una línea que vuelve a un nodo suyo tiene un bucle sin la cola', () => {
    const line = { kind: 'line', points: [p(0, 0), p(10, 0), p(20, -10), p(30, 0), p(10, 0)], nodes: [null, 'a', null, null, 'a'] }
    assert.deepEqual(lineLoops(line), [[1, 2, 3, 4]])
    assert.equal(fillable(line), true)
    assert.equal(loopsPath(line, line.points), 'M10 0L20 -10L30 0L10 0Z')
  })
  test('también vale el mismo sitio sin unir; una línea normal no se rellena', () => {
    assert.equal(lineLoops({ kind: 'line', points: [p(0, 0), p(10, 0), p(10, 10), p(0, 0)] }).length, 1)
    assert.equal(fillable({ kind: 'line', points: [p(0, 0), p(10, 0), p(10, 10)] }), false)
    assert.deepEqual(lineLoops({ kind: 'line', points: [p(0, 0), p(10, 0), p(0, 0)] }), [])
  })
  test('una curva Bézier que vuelve a su nodo rellena su bucle (por anclas, con tiradores)', () => {
    // anclas en 0, 3, 6: la 2.ª vuelta acaba en el nodo de la 1.ª ancla
    const curve = { kind: 'curve', points: [p(0, 0), p(10, -10), p(20, -10), p(30, 0), p(20, 10), p(10, 10), p(0, 0)], nodes: ['a', null, null, null, null, null, 'a'] }
    assert.deepEqual(lineLoops(curve), [[0, 1, 2, 3, 4, 5, 6]])
    assert.equal(fillable(curve), true)
    assert.match(loopsPath(curve, curve.points), /^M0,0C.*Z$/)
    assert.deepEqual(lineLoops({ kind: 'curve', points: [p(0, 0), p(10, -10), p(20, -10), p(30, 0)] }), [])
  })
})
