import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { curveClosed, curvePath, curvePoints, curveSegments, flattenCurve, isOpen, moveAnchor, moveControl, nearestOnCurve, pairedControl, splitCurve } from '../../src/features/drawing/curveGeometry.ts'
import { near } from './helpers.mjs'

const P = (x, y) => ({ x, y })
const a = { at: P(0, 0), in: P(-10, 0), out: P(10, 0) }, b = { at: P(100, 0), in: P(90, 10), out: P(110, -10) }, c = { at: P(100, 100), in: P(110, 90), out: P(90, 110) }

describe('curva Bézier', () => {
  test('disposición de puntos abierta y cerrada', () => {
    const open = curvePoints([a, b, c], false), closed = curvePoints([a, b, c], true)
    assert.equal(open.length, 7); assert.equal(closed.length, 9)
    assert.equal(curveClosed(open), false); assert.equal(curveClosed(closed), true)
    assert.equal(curveSegments(open).length, 2); assert.equal(curveSegments(closed).length, 3)
    assert.equal(isOpen({ kind: 'curve', points: open }), true); assert.equal(isOpen({ kind: 'curve', points: closed }), false)
    assert.ok(curvePath(closed).endsWith('Z'))
  })
  test('aplanar pasa por las anclas', () => {
    const flat = flattenCurve(curvePoints([a, b], false), 8)
    near(assert, flat[0], a.at); near(assert, flat.at(-1), b.at); assert.equal(flat.length, 9)
  })
  test('mover un ancla arrastra sus dos tiradores; un tirador simétrico refleja al otro', () => {
    const pts = curvePoints([a, b, c], false)
    const moved = moveAnchor(pts, 3, P(100, 20))
    near(assert, moved[2], P(90, 30)); near(assert, moved[4], P(110, 10))
    const sym = moveControl(pts, 4, P(120, 0), true)
    assert.equal(pairedControl(pts, 4), 2)
    near(assert, sym[2], P(80, 0))
    const loose = moveControl(pts, 4, P(120, 0), false)
    near(assert, loose[2], pts[2])
  })
  test('en la cerrada el último tirador se empareja con el primero', () => {
    const pts = curvePoints([a, b, c], true)
    assert.equal(pairedControl(pts, 1), 8); assert.equal(pairedControl(pts, 8), 1)
    const moved = moveAnchor(pts, 0, P(5, 5))
    near(assert, moved[8], P(-5, 5)); near(assert, moved[1], P(15, 5))
  })
  test('partir un tramo conserva la forma', () => {
    const pts = curvePoints([a, b], false), mid = nearestOnCurve(pts, P(50, 5))
    const split = splitCurve(pts, mid.k, mid.t)
    assert.equal(split.length, 7)
    near(assert, split[3], mid.at, 1e-9)
    const before = flattenCurve(pts, 64), after = flattenCurve(split, 32)
    for (const q of after) assert.ok(before.some(r => Math.hypot(r.x - q.x, r.y - q.y) < 1.5))
  })
})
