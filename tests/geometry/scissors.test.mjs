import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { cutPartners, cutPolyline, cutShape, ellipseCurve } from '../../src/features/drawing/scissors.ts'
import { projection as makeProjection } from './helpers.mjs'
const projection = makeProjection()

const shape = (kind, points, extra = {}) => ({ id: 's', kind, points, color: '#000000', width: 2, unit: 'world', ...extra })
const P = (x, y) => ({ x, y })
const near = (a, b) => Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6
const id = () => 'nuevo'

describe('Tijera', () => {
  test('un trazo se parte en dos en el punto de corte', () => {
    assert.deepEqual(cutPolyline([P(0, 0), P(10, 0)], P(4, 1)), [[P(0, 0), P(4, 0)], [P(4, 0), P(10, 0)]])
    assert.equal(cutPolyline([P(0, 0), P(10, 0)], P(-3, 0)), null)
  })
  test('una línea abierta: dos líneas, la segunda con id nuevo; el nodo queda en su sitio', () => {
    const parts = cutShape(shape('line', [P(0, 0), P(10, 0), P(20, 0)], { nodes: [null, 'a', 'b'] }), P(15, 2), projection, id)
    assert.equal(parts.length, 2)
    assert.deepEqual(parts[0].points, [P(0, 0), P(10, 0), P(15, 0)])
    assert.deepEqual(parts[0].nodes, [null, 'a', null])
    assert.equal(parts[1].id, 'nuevo')
    assert.deepEqual(parts[1].points, [P(15, 0), P(20, 0)])
    assert.deepEqual(parts[1].nodes, [null, 'b'])
  })
  test('cortar en un vértice intermedio: las dos partes lo comparten, el nodo solo en la primera', () => {
    const parts = cutShape(shape('line', [P(0, 0), P(10, 0), P(20, 0)], { nodes: [null, 'a', null] }), P(10, 1), projection, id)
    assert.deepEqual(parts[0].points, [P(0, 0), P(10, 0)])
    assert.deepEqual(parts[1].points, [P(10, 0), P(20, 0)])
    assert.deepEqual(parts[0].nodes, [null, 'a'])
    assert.equal(parts[1].nodes, undefined)
  })
  test('un polígono se abre en una línea que empieza y acaba en el corte', () => {
    const [line] = cutShape(shape('rectangle', [P(0, 0), P(10, 0), P(10, 10), P(0, 10)]), P(5, -1), projection, id)
    assert.equal(line.kind, 'line')
    assert.deepEqual(line.points, [P(5, 0), P(10, 0), P(10, 10), P(0, 10), P(0, 0), P(5, 0)])
  })
  test('una circunferencia pasa a curva abierta que empieza y acaba en el corte', () => {
    const [curve] = cutShape(shape('ellipse', [P(0, 0)], { radii: P(10, 10), ring: ['r'], marks: [45] }), P(0, 12), projection, id)
    assert.equal(curve.kind, 'curve')
    // Four arcs plus one anchor for the point made on it (45°); the ring node has no line in this test, so it adds nothing.
    assert.equal(curve.points.length, 16)
    assert.ok(near(curve.points[0], P(0, 10)))
    assert.ok(near(curve.points[15], P(0, 10)))
    assert.equal(curve.radii, undefined); assert.equal(curve.ring, undefined); assert.equal(curve.marks, undefined)
  })
  test('una circunferencia cortada conserva la línea unida a su borde (nodo en un ancla de la curva)', () => {
    const line = { ...shape('line', [P(10, 0), P(30, 0)], { nodes: ['r', null] }), id: 'l' }
    const [curve] = cutShape(shape('ellipse', [P(0, 0)], { radii: P(10, 10), ring: ['r'] }), P(0, 12), projection, id, [line])
    const i = curve.nodes.indexOf('r')
    assert.ok(i >= 0 && i % 3 === 0)
    assert.ok(Math.hypot(curve.points[i].x - 10, curve.points[i].y) < .05)
  })
  test('borde con borde: el contacto pasa a ancla de la curva y a punto unido en la otra circunferencia', () => {
    const a = shape('ellipse', [P(0, 0)], { radii: P(10, 10), contacts: [{ node: 'c', angle: 0 }] })
    const b = { ...shape('ellipse', [P(20, 0)], { radii: P(10, 10), contacts: [{ node: 'c', angle: 180 }] }), id: 'b' }
    const [curve] = cutShape(a, P(0, 12), projection, id, [a, b])
    assert.ok(curve.nodes.includes('c'))
    const [other] = cutPartners(a, [a, b])
    assert.equal(other.id, 'b'); assert.equal(other.contacts, undefined); assert.deepEqual(other.ring, ['c'])
  })
  test('la curva de la elipse pasa por sus cuatro extremos', () => {
    const q = ellipseCurve(P(0, 0), 20, 10, 0, P(30, 0))
    assert.ok(near(q[0], P(20, 0))); assert.ok(near(q[3], P(0, 10))); assert.ok(near(q[6], P(-20, 0))); assert.ok(near(q[9], P(0, -10)))
  })
  test('una curva abierta se parte en dos sin cambiar de forma', () => {
    const curve = shape('curve', [P(0, 0), P(0, 10), P(20, 10), P(20, 0)])
    const parts = cutShape(curve, P(10, 8), projection, id)
    assert.equal(parts.length, 2)
    assert.equal(parts[0].points.length, 4); assert.equal(parts[1].points.length, 4)
    assert.ok(near(parts[0].points[3], parts[1].points[0]))
  })
})
