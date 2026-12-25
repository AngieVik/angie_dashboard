import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { areaShapes, boxPolygon, insidePolygon, isArea, outsideParts } from '../../src/features/drawing/areaErase.ts'
import { projection as linear } from './helpers.mjs'

const P = (x, y) => ({ x, y })
// Screen = world: the figures' points are already in pixels.
const projection = linear()
const square = boxPolygon(P(10, 10), P(20, 20))

describe('goma por área', () => {
  test('dentro y fuera de un polígono', () => {
    assert.equal(insidePolygon(P(15, 15), square), true)
    assert.equal(insidePolygon(P(25, 15), square), false)
  })
  test('un trazo que cruza el área se queda con lo de fuera', () => {
    const parts = outsideParts([P(0, 15), P(30, 15)], square)
    assert.equal(parts.length, 2)
    assert.deepEqual(parts[0].map(p => p.x), [0, 10])
    assert.deepEqual(parts[1].map(p => p.x), [20, 30])
  })
  test('un trazo todo dentro desaparece y uno que no la toca no cambia', () => {
    assert.deepEqual(outsideParts([P(12, 12), P(18, 18)], square), [])
    assert.equal(outsideParts([P(0, 0), P(30, 0)], square), null)
  })
  test('el lazo se cierra con una recta del final al inicio', () => {
    // A «U» drawn from top left to top right: the straight closing line makes its inside a box.
    const lasso = [P(0, 0), P(0, 10), P(10, 10), P(10, 0)]
    assert.equal(insidePolygon(P(5, 5), lasso), true)
  })
  test('un clic o una raya no son un área', () => {
    assert.equal(isArea([P(0, 0)]), false)
    assert.equal(isArea([P(0, 0), P(30, 0), P(60, 1)]), false)
    assert.equal(isArea(square), true)
  })
  test('figuras: puntos dentro, lados que la cruzan y círculos enteros', () => {
    const base = { color: '#000000', width: 2, unit: 'world' }
    const objects = { shapes: [
      { ...base, id: 'dentro', kind: 'line', points: [P(0, 0), P(15, 15), P(30, 0)] },
      { ...base, id: 'cruza', kind: 'line', points: [P(0, 15), P(30, 15)] },
      { ...base, id: 'lejos', kind: 'line', points: [P(50, 50), P(60, 60)] },
      { ...base, id: 'circulo', kind: 'ellipse', points: [P(15, 15)], radii: { x: 2, y: 2 } },
    ] }
    const hit = areaShapes(objects, square, projection)
    assert.deepEqual([...hit.vertices.get('dentro')], [1])
    assert.deepEqual([...hit.sides.get('cruza')], [0])
    assert.equal(hit.vertices.has('lejos') || hit.sides.has('lejos'), false)
    assert.equal(hit.wholes.has('circulo'), true)
    assert.equal(areaShapes(objects, square, projection, true).wholes.size, 3)
  })
})
