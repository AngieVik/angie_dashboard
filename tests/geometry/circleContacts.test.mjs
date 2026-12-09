import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { contactPoints, syncContacts, tangentTarget, touch } from '../../src/features/drawing/shapeRing.ts'
import { connected } from '../../src/features/drawing/shapeLinks.ts'
import { near, projection, shape } from './helpers.mjs'

const circle = (x, y, r, extra) => shape({ kind: 'ellipse', points: [{ x, y }], radii: { x: r, y: r }, ...extra })
const p = projection()

describe('circunferencias borde con borde', () => {
  test('por fuera: el centro se coloca a rA + rB y el contacto en el borde de la otra', () => {
    const a = circle(0, 0, 10), b = circle(100, 0, 20)
    const t = tangentTarget(a, { x: 72, y: 0 }, [a, b], 8, p)
    assert.equal(t.id, b.id)
    near(assert, t.centre, { x: 70, y: 0 }); near(assert, t.contact, { x: 80, y: 0 })
  })
  test('por dentro: el centro a |rA − rB|', () => {
    const a = circle(0, 0, 10), b = circle(100, 0, 30)
    const t = tangentTarget(a, { x: 81, y: 0 }, [a, b], 8, p)
    near(assert, t.centre, { x: 80, y: 0 }); near(assert, t.contact, { x: 70, y: 0 })
  })
  test('lejos de ningún borde no hay contacto', () => {
    const a = circle(0, 0, 10), b = circle(100, 0, 20)
    assert.equal(tangentTarget(a, { x: 40, y: 0 }, [a, b], 8, p), null)
  })
  test('las elipses tocan por el borde a lo largo de la línea entre centros (aproximado)', () => {
    const b = circle(100, 0, 20)
    const e = shape({ id: 'e', kind: 'ellipse', points: [{ x: 0, y: 0 }], radii: { x: 10, y: 5 } })
    // Along x the ellipse reaches 10: centres 30 apart, contact on b's edge at x = 80.
    const t = tangentTarget(e, { x: 73, y: 0 }, [e, b], 8, p)
    near(assert, t.centre, { x: 70, y: 0 }); near(assert, t.contact, { x: 80, y: 0 })
    // Along y it reaches 5.
    const up = tangentTarget(e, { x: 100, y: -27 }, [e, b], 8, p)
    near(assert, up.centre, { x: 100, y: -25 }); near(assert, up.contact, { x: 100, y: -20 })
  })
  test('al mover una, la otra la sigue sin girar ni cambiar de tamaño', () => {
    const joined = touch([circle(70, 0, 10), circle(100, 0, 20)].map((c, i) => ({ ...c, id: 'c' + i })), 'c0', 'c1', { x: 80, y: 0 }, p)
    near(assert, contactPoints(joined[0], p)[0], { x: 80, y: 0 }); near(assert, contactPoints(joined[1], p)[0], { x: 80, y: 0 })
    const moved = [{ ...joined[0], points: [{ x: 70, y: 30 }] }, joined[1]]
    const after = syncContacts(moved, joined, p)
    near(assert, after[1].points[0], { x: 100, y: 30 }); near(assert, after[1].radii, { x: 20, y: 20 })
    assert.deepEqual([...connected(after, 'c0')].sort(), ['c0', 'c1'])
  })
  test('un contacto que se queda solo desaparece', () => {
    const joined = touch([circle(70, 0, 10), circle(100, 0, 20)].map((c, i) => ({ ...c, id: 'd' + i })), 'd0', 'd1', { x: 80, y: 0 }, p)
    const after = syncContacts([joined[0]], joined, p)
    assert.equal(after[0].contacts, undefined)
  })
})
