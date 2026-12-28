import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { labelTargets } from '../../src/features/drawing/labelTargets.ts'
import { projection, shape } from './helpers.mjs'

const pieces = list => list.reduce((n, t) => n + (t.d.match(/M/g)?.length ?? 0), 0)
const square = shape({ kind: 'rectangle', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }] })
const line = shape({ points: [{ x: 0, y: 200 }, { x: 100, y: 200 }, { x: 100, y: 300 }] })
const circle = shape({ kind: 'ellipse', points: [{ x: 300, y: 50 }], radii: { x: 40, y: 40 } })
const all = { shapes: [square, line, circle], labels: [], ink: [{ id: 'i', points: [{ x: 0, y: 400 }, { x: 50, y: 400 }], width: 3, color: '#000000' }] }
const count = (tool, labels = []) => pieces(labelTargets(tool, { ...all, labels }, projection()))

describe('sitios donde encaja una etiqueta (28-12)', () => {
  test('cada tipo marca solo lo suyo', () => {
    assert.equal(count('sideLabel'), 6)
    // Los extremos de una línea abierta no tienen ángulo.
    assert.equal(count('angleLabel'), 5)
    assert.equal(count('areaLabel'), 2); assert.equal(count('perimeterLabel'), 2); assert.equal(count('lengthLabel'), 1)
    // La de texto se pega a cualquier figura o trazo.
    assert.equal(count('label'), 4)
  })
  test('lo que ya tiene su etiqueta no se marca', () => {
    const own = extra => ({ id: 'l', text: '', point: { x: 0, y: 0 }, owner: square.id, ...extra })
    assert.equal(count('sideLabel', [own({ measure: 0 })]), 5)
    assert.equal(count('areaLabel', [own({ measure: 'area' })]), 1); assert.equal(count('perimeterLabel', [own({ measure: 'area' })]), 2)
    // Un vértice admite dos: el ángulo interior y el exterior.
    assert.equal(count('angleLabel', [own({ angle: 1 })]), 5)
    assert.equal(count('angleLabel', [own({ angle: 1 }), own({ angle: 1, angleOuter: true })]), 4)
  })
  test('de lejos no se marcan los lados que no se pueden acertar', () => {
    assert.equal(pieces(labelTargets('sideLabel', all, projection(.05))), 0)
  })
})
