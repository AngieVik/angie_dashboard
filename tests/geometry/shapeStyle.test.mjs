import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { arrowHeads, dashPattern, trimmedForArrows, withStyle } from '../../src/features/drawing/shapeStyle.ts'
import { near, shape } from './helpers.mjs'

describe('estilo de las figuras', () => {
  test('el patrón de discontinua y puntos crece con el grosor', () => {
    assert.equal(dashPattern(undefined, 3), null)
    assert.deepEqual(dashPattern('dash', 4), [12, 8])
    assert.deepEqual(dashPattern('dash', 1), [4, 3])
    assert.equal(dashPattern('dot', 4)[1], 8)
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
