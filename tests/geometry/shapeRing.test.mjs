import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { markPoints, nearestOnRing, ringAngle, ringPoint, syncRings } from '../../src/features/drawing/shapeRing.ts'
import { near, projection, shape } from './helpers.mjs'

const p = projection(2)
const circle = (extra) => shape({ kind: 'ellipse', points: [{ x: 50, y: 50 }], radii: { x: 10, y: 5 }, ...extra })

describe('puntos de la circunferencia', () => {
  test('ringPoint y ringAngle son inversos, también con elipse girada', () => {
    const c = circle({ rotation: 30 })
    for (const angle of [0, .7, 2, -2.5]) near(assert, ringAngle(c, ringPoint(c, angle, p), p), angle, 1e-9)
  })
  test('ringPoint tiene en cuenta la escala y el giro', () => {
    near(assert, ringPoint(circle(), 0, p), { x: 120, y: 100 })
    near(assert, ringPoint(circle({ rotation: 90 }), 0, p), { x: 100, y: 120 })
  })
  test('nearestOnRing da el punto del borde en su dirección y la distancia', () => {
    const { at, d } = nearestOnRing(circle({ radii: { x: 10, y: 10 } }), { x: 100, y: 130 }, p)
    near(assert, at, { x: 100, y: 120 })
    near(assert, d, 10)
  })
  test('markPoints sitúa los puntos creados (grados en sus ejes)', () => {
    near(assert, markPoints(circle({ marks: [90] }), p)[0], { x: 100, y: 110 })
  })
})

describe('syncRings', () => {
  const ring = (c) => ({ ...c, ring: ['n'] })
  const joined = (q) => shape({ points: [q, { x: 0, y: 0 }], nodes: ['n', null] })
  test('al mover la circunferencia el punto unido va al mismo sitio del borde', () => {
    const before = ring(circle({ radii: { x: 10, y: 10 } })), line = joined({ x: 60, y: 50 })
    const moved = { ...before, points: [{ x: 70, y: 40 }], radii: { x: 20, y: 20 } }
    const [, next] = syncRings([moved, line], [before, line], p)
    near(assert, next.points[0], { x: 90, y: 40 })
  })
  test('al mover solo el punto se desliza al borde', () => {
    const c = ring(circle({ radii: { x: 10, y: 10 } })), before = joined({ x: 60, y: 50 }), line = { ...before, points: [{ x: 50, y: 70 }, { x: 0, y: 0 }] }
    const [, next] = syncRings([c, line], [c, before], p)
    near(assert, next.points[0], { x: 50, y: 60 })
  })
  test('al mover un punto creado del borde se lleva las líneas unidas en él', () => {
    const before = ring(circle({ radii: { x: 10, y: 10 }, marks: [0] })), line = joined({ x: 60, y: 50 })
    const [, next] = syncRings([{ ...before, marks: [90] }, line], [before, line], p)
    near(assert, next.points[0], { x: 50, y: 60 })
  })
  test('sin cambios no mueve nada', () => {
    const c = ring(circle({ radii: { x: 10, y: 10 } })), line = joined({ x: 60, y: 50 })
    assert.deepEqual(syncRings([c, line], [c, line], p), [c, line])
  })
})
